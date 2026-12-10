import { randomUUID } from "node:crypto";
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  isNull,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { db } from "../../db/client.js";
import {
  type ProductStatus,
  productCategories,
  productImages,
  products,
} from "../../db/schema/catalog.js";

export type ProductRow = typeof products.$inferSelect;
type ProductValues = Omit<
  typeof products.$inferInsert,
  "id" | "storeId" | "imageUrl" | "createdAt" | "updatedAt" | "deletedAt"
>;
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Escapes LIKE wildcards so a search for "50%" matches the text "50%". */
function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/** A store's products that are not deleted, of any status unless one is given. */
export async function listProductsByStore(
  storeId: string,
  filter: { status?: ProductStatus; q?: string; categoryId?: string },
  page: number,
  pageSize: number,
): Promise<{ items: ProductRow[]; total: number }> {
  const conditions: SQL[] = [
    eq(products.storeId, storeId),
    isNull(products.deletedAt),
  ];
  if (filter.status) {
    conditions.push(eq(products.status, filter.status));
  }
  if (filter.categoryId) {
    conditions.push(eq(products.categoryId, filter.categoryId));
  }
  if (filter.q) {
    const pattern = likePattern(filter.q);
    const search = or(
      ilike(products.name, pattern),
      ilike(products.sku, pattern),
    );
    if (search) {
      conditions.push(search);
    }
  }
  const where = and(...conditions);

  const [items, totals] = await Promise.all([
    db
      .select()
      .from(products)
      .where(where)
      .orderBy(desc(products.updatedAt), desc(products.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ total: count() }).from(products).where(where),
  ]);
  return { items, total: totals[0]?.total ?? 0 };
}

type CatalogSort = "name" | "newest" | "updated" | "price_asc" | "price_desc";

/**
 * The order of a sort, ending in the id so pages never repeat or skip a
 * product. Products without a price go last in both price orders.
 */
function catalogOrder(sort: CatalogSort): SQL[] {
  switch (sort) {
    case "newest":
      return [desc(products.createdAt), desc(products.id)];
    case "updated":
      return [desc(products.updatedAt), desc(products.id)];
    case "price_asc":
      return [
        sql`${products.price} asc nulls last`,
        sql`lower(${products.name})`,
        asc(products.id),
      ];
    case "price_desc":
      return [
        sql`${products.price} desc nulls last`,
        sql`lower(${products.name})`,
        asc(products.id),
      ];
    default:
      return [sql`lower(${products.name})`, asc(products.id)];
  }
}

/**
 * A store's active products, optionally of one category. Prices are
 * compared as numbers, whatever their currency.
 */
export async function listCatalogProducts(
  storeId: string,
  categoryId: string | undefined,
  sort: CatalogSort,
  page: number,
  pageSize: number,
): Promise<{ items: ProductRow[]; total: number }> {
  const conditions: SQL[] = [
    eq(products.storeId, storeId),
    eq(products.status, "ACTIVE"),
    isNull(products.deletedAt),
  ];
  if (categoryId) {
    conditions.push(eq(products.categoryId, categoryId));
  }
  const where = and(...conditions);
  const [items, totals] = await Promise.all([
    db
      .select()
      .from(products)
      .where(where)
      .orderBy(...catalogOrder(sort))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ total: count() }).from(products).where(where),
  ]);
  return { items, total: totals[0]?.total ?? 0 };
}

/**
 * A store's categories that have active products, in display order, with
 * how many each has. Empty categories are left out of the public catalog.
 */
export async function listCatalogCategories(
  storeId: string,
): Promise<{ id: string; name: string; productCount: number }[]> {
  return db
    .select({
      id: productCategories.id,
      name: productCategories.name,
      productCount: count(products.id),
    })
    .from(productCategories)
    .innerJoin(
      products,
      and(
        eq(products.categoryId, productCategories.id),
        eq(products.status, "ACTIVE"),
        isNull(products.deletedAt),
      ),
    )
    .where(
      and(
        eq(productCategories.storeId, storeId),
        isNull(productCategories.deletedAt),
      ),
    )
    .groupBy(
      productCategories.id,
      productCategories.name,
      productCategories.sortOrder,
    )
    .orderBy(
      asc(productCategories.sortOrder),
      sql`lower(${productCategories.name})`,
    );
}

/** A product that is not deleted. */
export async function findProduct(id: string): Promise<ProductRow | null> {
  const [row] = await db
    .select()
    .from(products)
    .where(and(eq(products.id, id), isNull(products.deletedAt)))
    .limit(1);
  return row ?? null;
}

/** A product's image URLs, main image first. */
export async function listProductImages(productId: string): Promise<string[]> {
  const rows = await db
    .select({ url: productImages.url })
    .from(productImages)
    .where(eq(productImages.productId, productId))
    .orderBy(asc(productImages.position));
  return rows.map((row) => row.url);
}

/** Whether another live product of the store uses this SKU, ignoring case. */
export async function skuTaken(
  storeId: string,
  sku: string,
  exceptProductId?: string,
): Promise<boolean> {
  const conditions: SQL[] = [
    eq(products.storeId, storeId),
    isNull(products.deletedAt),
    sql`lower(${products.sku}) = lower(${sku})`,
  ];
  if (exceptProductId) {
    conditions.push(ne(products.id, exceptProductId));
  }
  const [row] = await db
    .select({ id: products.id })
    .from(products)
    .where(and(...conditions))
    .limit(1);
  return row !== undefined;
}

async function replaceImages(
  tx: Transaction,
  productId: string,
  urls: string[],
): Promise<void> {
  await tx.delete(productImages).where(eq(productImages.productId, productId));
  if (urls.length > 0) {
    await tx.insert(productImages).values(
      urls.map((url, position) => ({
        id: randomUUID(),
        productId,
        url,
        position,
      })),
    );
  }
}

/** Creates a product and its images in one transaction. */
export async function insertProduct(
  storeId: string,
  values: ProductValues,
  images: string[],
): Promise<ProductRow> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(products)
      .values({
        ...values,
        id: randomUUID(),
        storeId,
        imageUrl: images[0] ?? null,
      })
      .returning();
    if (!row) {
      throw new Error("Product insert returned no row.");
    }
    await replaceImages(tx, row.id, images);
    return row;
  });
}

/**
 * Changes a product, and when `images` is given, replaces its images and
 * the main image copy. Returns null if the product was deleted meanwhile.
 */
export async function updateProductRow(
  id: string,
  values: Partial<ProductValues>,
  images: string[] | undefined,
): Promise<ProductRow | null> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(products)
      .set({
        ...values,
        ...(images !== undefined && { imageUrl: images[0] ?? null }),
        updatedAt: new Date(),
      })
      .where(and(eq(products.id, id), isNull(products.deletedAt)))
      .returning();
    if (!row) {
      return null;
    }
    if (images !== undefined) {
      await replaceImages(tx, id, images);
    }
    return row;
  });
}

/** Marks a product deleted; it leaves every list and frees its SKU. */
export async function softDeleteProduct(id: string): Promise<boolean> {
  const rows = await db
    .update(products)
    .set({ deletedAt: new Date() })
    .where(and(eq(products.id, id), isNull(products.deletedAt)))
    .returning({ id: products.id });
  return rows.length > 0;
}
