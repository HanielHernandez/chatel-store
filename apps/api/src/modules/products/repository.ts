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
  notInArray,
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
  productVariants,
  stores,
} from "../../db/schema/catalog.js";
import { claimProductFiles, fileIdAt } from "../files/repository.js";

export type ProductRow = typeof products.$inferSelect;
export type VariantRow = typeof productVariants.$inferSelect;

/** A variant to save: with the id of a saved one to change it, else new. */
export type VariantValues = {
  id?: string;
  name: string;
  price: number | null;
  stock: number | null;
};
type ProductValues = Omit<
  typeof products.$inferInsert,
  "id" | "storeId" | "imageUrl" | "createdAt" | "updatedAt" | "deletedAt"
>;
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Escapes LIKE wildcards so a search for "50%" matches the text "50%". */
function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

type ProductFilter = {
  status?: ProductStatus;
  q?: string;
  categoryId?: string;
};

function productConditions(filter: ProductFilter): SQL[] {
  const conditions: SQL[] = [isNull(products.deletedAt)];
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
  return conditions;
}

/** A store's products that are not deleted, of any status unless one is given. */
export async function listProductsByStore(
  storeId: string,
  filter: ProductFilter,
  page: number,
  pageSize: number,
): Promise<{ items: ProductRow[]; total: number }> {
  const where = and(
    eq(products.storeId, storeId),
    ...productConditions(filter),
  );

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

/** Products of every store that is not deleted, or of one, with its name. */
export async function listProductsOfAllStores(
  filter: ProductFilter & { storeId?: string },
  page: number,
  pageSize: number,
): Promise<{
  items: { product: ProductRow; storeName: string }[];
  total: number;
}> {
  const where = and(
    isNull(stores.deletedAt),
    filter.storeId ? eq(products.storeId, filter.storeId) : undefined,
    ...productConditions(filter),
  );
  const [items, totals] = await Promise.all([
    db
      .select({ product: products, storeName: stores.name })
      .from(products)
      .innerJoin(stores, eq(products.storeId, stores.id))
      .where(where)
      .orderBy(desc(products.updatedAt), desc(products.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db
      .select({ total: count() })
      .from(products)
      .innerJoin(stores, eq(products.storeId, stores.id))
      .where(where),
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

/** A product's variants, in display order. */
export async function listProductVariants(
  productId: string,
): Promise<VariantRow[]> {
  return db
    .select()
    .from(productVariants)
    .where(eq(productVariants.productId, productId))
    .orderBy(asc(productVariants.position));
}

/** The ids of a product's saved variants. */
export async function listVariantIds(productId: string): Promise<string[]> {
  const rows = await db
    .select({ id: productVariants.id })
    .from(productVariants)
    .where(eq(productVariants.productId, productId));
  return rows.map((row) => row.id);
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
        fileId: fileIdAt(url),
        position,
      })),
    );
    await claimProductFiles(tx, productId);
  }
}

/**
 * Makes a product's variants the given list, in its order: saved variants
 * left out are deleted (past order lines keep their copied names), those
 * with an id are changed in place, and the rest are added.
 */
async function replaceVariants(
  tx: Transaction,
  productId: string,
  variants: VariantValues[],
): Promise<VariantRow[]> {
  const keep = variants.flatMap((variant) => (variant.id ? [variant.id] : []));
  await tx
    .delete(productVariants)
    .where(
      and(
        eq(productVariants.productId, productId),
        keep.length > 0 ? notInArray(productVariants.id, keep) : undefined,
      ),
    );
  const saved: VariantRow[] = [];
  for (const [position, variant] of variants.entries()) {
    const values = {
      name: variant.name,
      price: variant.price,
      stock: variant.stock,
      position,
    };
    const [row] = variant.id
      ? await tx
          .update(productVariants)
          .set({ ...values, updatedAt: new Date() })
          .where(
            and(
              eq(productVariants.id, variant.id),
              eq(productVariants.productId, productId),
            ),
          )
          .returning()
      : await tx
          .insert(productVariants)
          .values({ ...values, id: randomUUID(), productId })
          .returning();
    if (!row) {
      throw new Error(`Variant ${variant.id} of ${productId} was not saved.`);
    }
    saved.push(row);
  }
  return saved;
}

/** Creates a product, its images and its variants in one transaction. */
export async function insertProduct(
  storeId: string,
  values: ProductValues,
  images: string[],
  variants: VariantValues[] = [],
): Promise<{ row: ProductRow; variants: VariantRow[] }> {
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
    return { row, variants: await replaceVariants(tx, row.id, variants) };
  });
}

/**
 * Changes a product, and when `images` is given, replaces its images and
 * the main image copy; when `variants` is given, replaces its variants.
 * Returns null if the product was deleted meanwhile.
 */
export async function updateProductRow(
  id: string,
  values: Partial<ProductValues>,
  images: string[] | undefined,
  variants?: VariantValues[],
): Promise<{ row: ProductRow; variants: VariantRow[] | null } | null> {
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
    return {
      row,
      variants: variants ? await replaceVariants(tx, id, variants) : null,
    };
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
