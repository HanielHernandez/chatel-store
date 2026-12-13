import {
  and,
  asc,
  count,
  desc,
  eq,
  max,
  min,
  type SQL,
  sql,
} from "drizzle-orm";
import { db } from "../../db/client.js";
import { productSearch } from "../../db/schema/search.js";

/**
 * Public product search on Postgres full-text search. `product_search` holds
 * only public products (active, undeleted, of a store that is not deleted),
 * kept in step by triggers (migration `0021`), so nothing here filters by
 * status. The database functions do the Spanish work: accents and case never
 * matter, words match as prefixes or by stem, and longer words allow a typo.
 */

/** One public product as search returns it. */
export type ProductSearchHit = {
  id: string;
  storeId: string;
  storeName: string;
  storeSlug: string;
  categoryId: string | null;
  categoryName: string | null;
  name: string;
  price: number | null;
  currency: string | null;
  imageUrl: string | null;
  soldOut: boolean;
};

export const productSearchSorts = [
  "relevance",
  "name",
  "newest",
  "updated",
  "price_asc",
  "price_desc",
] as const;

export type ProductSearchSort = (typeof productSearchSorts)[number];

const hitColumns = {
  id: productSearch.productId,
  storeId: productSearch.storeId,
  storeName: productSearch.storeName,
  storeSlug: productSearch.storeSlug,
  categoryId: productSearch.categoryId,
  categoryName: productSearch.categoryName,
  name: productSearch.name,
  price: productSearch.price,
  currency: productSearch.currency,
  imageUrl: productSearch.imageUrl,
  soldOut: productSearch.soldOut,
};

/** A to Z by bytes, like the old index, so "a" and "á" never interleave. */
const byName = sql`${productSearch.nameSort} collate "C"`;

/**
 * The parsed query for `q`, or null when it has no words left to search
 * (empty, or only punctuation). Parsed once per request: typo lookups read
 * the word list, and every query of a request reuses the result.
 */
async function parseQuery(q: string): Promise<string | null> {
  if (q.trim() === "") {
    return null;
  }
  const result = await db.execute<{ query: string | null }>(
    sql`select product_search_query(${q})::text as query`,
  );
  return result.rows[0]?.query ?? null;
}

/** Matches the parsed query; with no query, every product matches. */
function matches(query: string | null): SQL | undefined {
  return query === null
    ? undefined
    : sql`${productSearch.document} @@ ${query}::tsquery`;
}

function orderBy(sort: ProductSearchSort, query: string | null): SQL[] {
  const tieBreak = [asc(byName), asc(productSearch.productId)];
  switch (sort) {
    case "relevance":
      return query === null
        ? tieBreak
        : [
            desc(sql`ts_rank_cd(${productSearch.document}, ${query}::tsquery)`),
            ...tieBreak,
          ];
    case "newest":
      return [desc(productSearch.createdAt), asc(productSearch.productId)];
    case "updated":
      return [desc(productSearch.updatedAt), asc(productSearch.productId)];
    case "price_asc":
      return [sql`${productSearch.price} asc nulls last`, ...tieBreak];
    case "price_desc":
      return [sql`${productSearch.price} desc nulls last`, ...tieBreak];
    default:
      return tieBreak;
  }
}

async function hitsPage(
  where: SQL | undefined,
  sort: ProductSearchSort,
  query: string | null,
  page: number,
  pageSize: number,
): Promise<ProductSearchHit[]> {
  return db
    .select(hitColumns)
    .from(productSearch)
    .where(where)
    .orderBy(...orderBy(sort, query))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
}

export type ProductSearchQuery = {
  q: string;
  storeId: string;
  categoryId?: string;
  sort: ProductSearchSort;
  page: number;
  pageSize: number;
};

export type ProductSearchResult = {
  hits: ProductSearchHit[];
  /** Matches with the category filter applied. */
  total: number;
  /** Matches in every category, ignoring the category filter. */
  allTotal: number;
  /** Matches per category id, ignoring the category filter. */
  categoryCounts: Record<string, number>;
};

/**
 * One store's products matching `q`, with typo tolerance. Category counts
 * ignore the selected category, so the other categories still show how
 * many matches they hold.
 */
export async function searchStoreProducts(
  query: ProductSearchQuery,
): Promise<ProductSearchResult> {
  const parsed = await parseQuery(query.q);
  const storeMatches = and(
    eq(productSearch.storeId, query.storeId),
    matches(parsed),
  );
  const [hits, facets] = await Promise.all([
    hitsPage(
      query.categoryId
        ? and(storeMatches, eq(productSearch.categoryId, query.categoryId))
        : storeMatches,
      query.sort,
      parsed,
      query.page,
      query.pageSize,
    ),
    db
      .select({ categoryId: productSearch.categoryId, total: count() })
      .from(productSearch)
      .where(storeMatches)
      .groupBy(productSearch.categoryId),
  ]);

  let allTotal = 0;
  const categoryCounts: Record<string, number> = {};
  for (const row of facets) {
    allTotal += row.total;
    if (row.categoryId) {
      categoryCounts[row.categoryId] = row.total;
    }
  }
  return {
    hits,
    total: query.categoryId
      ? (categoryCounts[query.categoryId] ?? 0)
      : allTotal,
    allTotal,
    categoryCounts,
  };
}

export type MarketplaceSearchQuery = {
  q: string;
  /** A product category name, shared by every store that uses it. */
  categoryName?: string;
  /** Only products of stores in this store category. */
  storeCategoryId?: string;
  /** Inclusive bounds. The number ignores the currency. */
  priceMin?: number;
  priceMax?: number;
  sort: ProductSearchSort;
  page: number;
  pageSize: number;
};

export type MarketplaceSearchResult = ProductSearchResult & {
  /** Lowest and highest price among the matches, ignoring the slider. */
  priceBounds: { min: number; max: number } | null;
};

/** Inclusive price bounds. A missing bound leaves that side open. */
function priceSpan(min?: number, max?: number): SQL | undefined {
  return and(
    min === undefined ? undefined : sql`${productSearch.price} >= ${min}`,
    max === undefined ? undefined : sql`${productSearch.price} <= ${max}`,
  );
}

/**
 * Public products from every store matching `q`. Category counts ignore the
 * selected category, and the price bounds ignore the slider, so both filters
 * stay usable while one of them is applied.
 */
export async function searchProducts(
  query: MarketplaceSearchQuery,
): Promise<MarketplaceSearchResult> {
  const parsed = await parseQuery(query.q);
  const base = and(
    matches(parsed),
    query.storeCategoryId
      ? eq(productSearch.storeCategoryId, query.storeCategoryId)
      : undefined,
  );
  const category = query.categoryName
    ? eq(productSearch.categoryName, query.categoryName)
    : undefined;
  const price = priceSpan(query.priceMin, query.priceMax);

  const [hits, facets, bounds] = await Promise.all([
    hitsPage(
      and(base, category, price),
      query.sort,
      parsed,
      query.page,
      query.pageSize,
    ),
    // Category counts keep the price, so the other categories stay visible.
    db
      .select({ categoryName: productSearch.categoryName, total: count() })
      .from(productSearch)
      .where(and(base, price))
      .groupBy(productSearch.categoryName),
    // Bounds keep the category and ignore the slider, so the track stays put.
    db
      .select({
        min: min(productSearch.price),
        max: max(productSearch.price),
      })
      .from(productSearch)
      .where(and(base, category)),
  ]);

  let allTotal = 0;
  const categoryCounts: Record<string, number> = {};
  for (const row of facets) {
    allTotal += row.total;
    if (row.categoryName) {
      categoryCounts[row.categoryName] = row.total;
    }
  }
  const low = bounds[0]?.min;
  const high = bounds[0]?.max;
  return {
    hits,
    total: query.categoryName
      ? (categoryCounts[query.categoryName] ?? 0)
      : allTotal,
    allTotal,
    categoryCounts,
    priceBounds:
      low != null && high != null
        ? { min: Number(low), max: Number(high) }
        : null,
  };
}

/** The first matches for a search box, without category counts. */
export async function suggestProducts(
  q: string,
  limit = 10,
): Promise<ProductSearchHit[]> {
  const parsed = await parseQuery(q);
  if (parsed === null) {
    return [];
  }
  return hitsPage(matches(parsed), "relevance", parsed, 1, limit);
}

/**
 * Rebuilds every search row from the products. Only needed after changing
 * how documents are built; triggers keep the rows current otherwise.
 */
export async function reindexAllProducts(): Promise<number> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`delete from product_search`);
    await tx.execute(
      sql`select refresh_product_search(array(select id from product))`,
    );
    const [row] = await tx.select({ total: count() }).from(productSearch);
    return row?.total ?? 0;
  });
}
