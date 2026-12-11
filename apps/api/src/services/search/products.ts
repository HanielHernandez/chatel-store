import {
  MeilisearchApiError,
  type MultiSearchParams,
  type Settings,
} from "meilisearch";
import { filterValue, indexName, searchClient } from "./client.js";

/**
 * One public product in the search index: an active, undeleted product of
 * a store that is not deleted. Everything here is shown to anyone, so the
 * index never holds drafts, archived products or private fields.
 */
export type ProductSearchDocument = {
  id: string;
  storeId: string;
  storeName: string;
  storeSlug: string;
  /** The admin category of the store, such as "Moda". */
  storeCategoryId: string;
  categoryId: string | null;
  categoryName: string | null;
  name: string;
  /** The name lowercased without accents, for sorting A to Z. */
  nameSort: string;
  description: string | null;
  sku: string | null;
  price: number | null;
  currency: string | null;
  imageUrl: string | null;
  /** Milliseconds since the epoch, for sorting. */
  createdAt: number;
  updatedAt: number;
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

export function productIndex() {
  return searchClient.index<ProductSearchDocument>(indexName("products"));
}

const productIndexSettings: Settings = {
  // Earlier attributes weigh more when ranking matches.
  searchableAttributes: [
    "name",
    "categoryName",
    "sku",
    "description",
    "storeName",
  ],
  filterableAttributes: [
    "storeId",
    "storeCategoryId",
    "categoryId",
    "categoryName",
    "currency",
    "price",
  ],
  sortableAttributes: ["nameSort", "price", "createdAt", "updatedAt"],
  displayedAttributes: ["*"],
  // Catalogs are in Spanish: stemming and tokenizing follow it.
  localizedAttributes: [{ attributePatterns: ["*"], locales: ["spa"] }],
  // A store has at most 200 categories; the marketplace counts more names.
  faceting: { maxValuesPerFacet: 1_000 },
  pagination: { maxTotalHits: 10_000 },
};

/**
 * Creates the product index if needed and applies its settings. Safe to run
 * at every start: unchanged settings cost Meilisearch nothing.
 */
export async function ensureProductIndex(): Promise<void> {
  await productIndex().updateSettings(productIndexSettings).waitTask();
}

/** Lowercase, without accents: "Ñandú Éxito" becomes "nandu exito". */
export function sortKey(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

function sortRules(sort: ProductSearchSort): string[] | undefined {
  switch (sort) {
    case "relevance":
      return undefined;
    case "newest":
      return ["createdAt:desc"];
    case "updated":
      return ["updatedAt:desc"];
    case "price_asc":
      return ["price:asc", "nameSort:asc"];
    case "price_desc":
      return ["price:desc", "nameSort:asc"];
    default:
      return ["nameSort:asc"];
  }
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
  hits: ProductSearchDocument[];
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
  const uid = indexName("products");
  const storeFilter = `storeId = ${filterValue(query.storeId)}`;
  const hitsFilter = query.categoryId
    ? `${storeFilter} AND categoryId = ${filterValue(query.categoryId)}`
    : storeFilter;

  try {
    const { results } = await searchClient.multiSearch<
      MultiSearchParams,
      ProductSearchDocument
    >({
      queries: [
        {
          indexUid: uid,
          q: query.q,
          filter: hitsFilter,
          sort: sortRules(query.sort),
          page: query.page,
          hitsPerPage: query.pageSize,
        },
        {
          indexUid: uid,
          q: query.q,
          filter: storeFilter,
          facets: ["categoryId"],
          page: 1,
          hitsPerPage: 0,
        },
      ],
    });
    const [hits, facets] = results;
    return {
      hits: (hits?.hits ?? []) as ProductSearchDocument[],
      total: hits?.totalHits ?? 0,
      allTotal: facets?.totalHits ?? 0,
      categoryCounts: facets?.facetDistribution?.categoryId ?? {},
    };
  } catch (error) {
    // An index nothing was written to yet holds no products.
    if (
      error instanceof MeilisearchApiError &&
      error.cause?.code === "index_not_found"
    ) {
      return { hits: [], total: 0, allTotal: 0, categoryCounts: {} };
    }
    throw error;
  }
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

function andFilter(parts: (string | undefined)[]): string | undefined {
  const present = parts.filter((part) => part !== undefined);
  return present.length > 0 ? present.join(" AND ") : undefined;
}

/** Inclusive price bounds. A missing bound leaves that side open. */
function priceSpanFilter(min?: number, max?: number): string | undefined {
  const parts: string[] = [];
  if (min !== undefined) {
    parts.push(`price >= ${min}`);
  }
  if (max !== undefined) {
    parts.push(`price <= ${max}`);
  }
  return parts.length > 0 ? parts.join(" AND ") : undefined;
}

function readPriceBounds(
  stats: { min: number; max: number } | undefined,
): { min: number; max: number } | null {
  if (
    !stats ||
    !Number.isFinite(stats.min) ||
    !Number.isFinite(stats.max) ||
    stats.min > stats.max
  ) {
    return null;
  }
  return { min: stats.min, max: stats.max };
}

/**
 * Public products from every store matching `q`. Category counts ignore the
 * selected category, and the price bounds ignore the slider, so both filters
 * stay usable while one of them is applied.
 */
export async function searchProducts(
  query: MarketplaceSearchQuery,
): Promise<MarketplaceSearchResult> {
  const uid = indexName("products");
  const categoryFilter = query.categoryName
    ? `categoryName = ${filterValue(query.categoryName)}`
    : undefined;
  const priceFilter = priceSpanFilter(query.priceMin, query.priceMax);
  const storeCategoryFilter = query.storeCategoryId
    ? `storeCategoryId = ${filterValue(query.storeCategoryId)}`
    : undefined;

  try {
    const { results } = await searchClient.multiSearch<
      MultiSearchParams,
      ProductSearchDocument
    >({
      queries: [
        {
          indexUid: uid,
          q: query.q,
          filter: andFilter([storeCategoryFilter, categoryFilter, priceFilter]),
          sort: sortRules(query.sort),
          page: query.page,
          hitsPerPage: query.pageSize,
        },
        {
          indexUid: uid,
          q: query.q,
          // Category counts keep the price, so the other categories stay visible.
          filter: andFilter([storeCategoryFilter, priceFilter]),
          facets: ["categoryName"],
          page: 1,
          hitsPerPage: 0,
        },
        {
          indexUid: uid,
          q: query.q,
          // Bounds keep the category and ignore the slider, so the track stays put.
          filter: andFilter([storeCategoryFilter, categoryFilter]),
          facets: ["price"],
          page: 1,
          hitsPerPage: 0,
        },
      ],
    });
    const [hits, categories, prices] = results;
    const categoryCounts: Record<string, number> = {};
    for (const [name, count] of Object.entries(
      categories?.facetDistribution?.categoryName ?? {},
    )) {
      if (name) {
        categoryCounts[name] = count;
      }
    }
    return {
      hits: (hits?.hits ?? []) as ProductSearchDocument[],
      total: hits?.totalHits ?? 0,
      allTotal: categories?.totalHits ?? 0,
      categoryCounts,
      priceBounds: readPriceBounds(prices?.facetStats?.price),
    };
  } catch (error) {
    if (
      error instanceof MeilisearchApiError &&
      error.cause?.code === "index_not_found"
    ) {
      return {
        hits: [],
        total: 0,
        allTotal: 0,
        categoryCounts: {},
        priceBounds: null,
      };
    }
    throw error;
  }
}

/** The first matches for a search box, without category counts. */
export async function suggestProducts(
  q: string,
  limit = 10,
): Promise<ProductSearchDocument[]> {
  try {
    const result = await productIndex().search(q, {
      limit,
    });
    return result.hits;
  } catch (error) {
    if (
      error instanceof MeilisearchApiError &&
      error.cause?.code === "index_not_found"
    ) {
      return [];
    }
    throw error;
  }
}
