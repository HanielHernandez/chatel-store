import { randomUUID } from "node:crypto";
import { and, asc, count, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import {
  maxProductCategories,
  productCategories,
  products,
} from "../../db/schema/catalog.js";
import { ApiError } from "../../http/errors.js";
import { normalizeName } from "../imports/matching.js";

export function categoryLimitError(): ApiError {
  return new ApiError(
    409,
    "CATEGORY_LIMIT",
    `Una tienda puede tener hasta ${maxProductCategories} categorías.`,
  );
}

export type ProductCategoryRow = typeof productCategories.$inferSelect;
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = Transaction | typeof db;

/**
 * The key two category names share when they are the same category: case,
 * accents and spacing ignored, so "Bebidas" and "bébidas " are one.
 */
export function categoryKey(name: string): string {
  return normalizeName(name);
}

/** A store's categories that are not deleted, in display order. */
export async function listStoreCategories(
  storeId: string,
  tx: Executor = db,
): Promise<ProductCategoryRow[]> {
  return tx
    .select()
    .from(productCategories)
    .where(
      and(
        eq(productCategories.storeId, storeId),
        isNull(productCategories.deletedAt),
      ),
    )
    .orderBy(
      asc(productCategories.sortOrder),
      sql`lower(${productCategories.name})`,
      asc(productCategories.id),
    );
}

/** How many live products each category of the store has. */
export async function countProductsByCategory(
  storeId: string,
): Promise<Map<string, number>> {
  const rows = await db
    .select({ categoryId: products.categoryId, total: count() })
    .from(products)
    .where(and(eq(products.storeId, storeId), isNull(products.deletedAt)))
    .groupBy(products.categoryId);
  return new Map(
    rows.flatMap((row) =>
      row.categoryId ? [[row.categoryId, row.total] as const] : [],
    ),
  );
}

export async function findCategory(
  id: string,
): Promise<ProductCategoryRow | null> {
  const [row] = await db
    .select()
    .from(productCategories)
    .where(
      and(eq(productCategories.id, id), isNull(productCategories.deletedAt)),
    )
    .limit(1);
  return row ?? null;
}

/** A live category of this store, or null: never another store's. */
export async function findStoreCategory(
  storeId: string,
  id: string,
): Promise<ProductCategoryRow | null> {
  const row = await findCategory(id);
  return row && row.storeId === storeId ? row : null;
}

/** Names of live categories by id, for showing them next to products. */
export async function findCategoryNames(
  ids: (string | null)[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  if (wanted.length === 0) {
    return new Map();
  }
  const rows = await db
    .select({ id: productCategories.id, name: productCategories.name })
    .from(productCategories)
    .where(
      and(
        inArray(productCategories.id, wanted),
        isNull(productCategories.deletedAt),
      ),
    );
  return new Map(rows.map((row) => [row.id, row.name]));
}

/** The position after the store's last category, so a new one goes last. */
export async function nextSortOrder(
  storeId: string,
  tx: Executor = db,
): Promise<number> {
  const [row] = await tx
    .select({
      next: sql<number>`coalesce(max(${productCategories.sortOrder}), 0)::int + 1`,
    })
    .from(productCategories)
    .where(
      and(
        eq(productCategories.storeId, storeId),
        isNull(productCategories.deletedAt),
      ),
    );
  return row?.next ?? 1;
}

/**
 * Numbers the store's categories 1, 2, 3… in the order of `ids`, in one
 * statement. The caller checks that `ids` are exactly its live categories.
 */
export async function setCategoryOrder(
  storeId: string,
  ids: string[],
): Promise<void> {
  await db.execute(sql`
    update ${productCategories} as c
    set sort_order = o.position, updated_at = now()
    from jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)
      with ordinality as o(id, position)
    where c.id = o.id and c.store_id = ${storeId} and c.deleted_at is null
  `);
}

export async function insertCategory(
  storeId: string,
  values: { name: string; sortOrder: number },
): Promise<ProductCategoryRow> {
  const [row] = await db
    .insert(productCategories)
    .values({ id: randomUUID(), storeId, ...values })
    .returning();
  if (!row) {
    throw new Error("Product category insert returned no row.");
  }
  return row;
}

export async function updateCategoryRow(
  id: string,
  values: { name?: string; sortOrder?: number },
): Promise<ProductCategoryRow | null> {
  const [row] = await db
    .update(productCategories)
    .set({ ...values, updatedAt: new Date() })
    .where(
      and(eq(productCategories.id, id), isNull(productCategories.deletedAt)),
    )
    .returning();
  return row ?? null;
}

/**
 * Marks a category deleted and takes it off its products, in one
 * transaction. The products stay, without a category.
 */
export async function softDeleteCategory(id: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .update(productCategories)
      .set({ deletedAt: new Date() })
      .where(
        and(eq(productCategories.id, id), isNull(productCategories.deletedAt)),
      )
      .returning({ id: productCategories.id });
    if (rows.length === 0) {
      return false;
    }
    await tx
      .update(products)
      .set({ categoryId: null })
      .where(eq(products.categoryId, id));
    return true;
  });
}

/**
 * The ids of the store's categories with these names, creating the missing
 * ones with the first spelling given. Keyed by `categoryKey`. Runs inside
 * the caller's transaction; a category another request creates meanwhile
 * is picked up rather than duplicated.
 */
export async function findOrCreateCategories(
  tx: Transaction,
  storeId: string,
  names: string[],
): Promise<{ ids: Map<string, string>; created: number }> {
  const ids = new Map<string, string>();
  for (const row of await listStoreCategories(storeId, tx)) {
    const key = categoryKey(row.name);
    if (!ids.has(key)) {
      ids.set(key, row.id);
    }
  }

  const missing = new Map<string, string>();
  for (const name of names) {
    const key = categoryKey(name);
    if (!ids.has(key) && !missing.has(key)) {
      missing.set(key, name.trim());
    }
  }
  if (missing.size === 0) {
    return { ids, created: 0 };
  }
  if (ids.size + missing.size > maxProductCategories) {
    throw categoryLimitError();
  }

  const first = await nextSortOrder(storeId, tx);
  const inserted = await tx
    .insert(productCategories)
    .values(
      [...missing.values()].map((name, index) => ({
        id: randomUUID(),
        storeId,
        name,
        sortOrder: first + index,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: productCategories.id, name: productCategories.name });
  for (const row of inserted) {
    ids.set(categoryKey(row.name), row.id);
  }

  // Names another request created between our read and the insert.
  if (inserted.length < missing.size) {
    for (const row of await listStoreCategories(storeId, tx)) {
      const key = categoryKey(row.name);
      if (!ids.has(key)) {
        ids.set(key, row.id);
      }
    }
  }
  return { ids, created: inserted.length };
}
