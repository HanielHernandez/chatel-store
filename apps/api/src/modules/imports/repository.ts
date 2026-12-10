import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  sql,
} from "drizzle-orm";
import { db } from "../../db/client.js";
import { productCategories, products } from "../../db/schema/catalog.js";
import {
  type ImportColumnMapping,
  importItems,
  importJobs,
} from "../../db/schema/imports.js";

export type ImportJobRow = typeof importJobs.$inferSelect;
export type ImportItemRow = typeof importItems.$inferSelect;

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function countJobsSince(
  userId: string,
  since: Date,
  tx: Transaction | typeof db = db,
): Promise<number> {
  const [row] = await tx
    .select({ total: count() })
    .from(importJobs)
    .where(and(eq(importJobs.userId, userId), gt(importJobs.createdAt, since)));
  return row?.total ?? 0;
}

export async function oldestJobSince(
  userId: string,
  since: Date,
): Promise<Date | null> {
  const [row] = await db
    .select({ createdAt: importJobs.createdAt })
    .from(importJobs)
    .where(and(eq(importJobs.userId, userId), gt(importJobs.createdAt, since)))
    .orderBy(asc(importJobs.createdAt))
    .limit(1);
  return row?.createdAt ?? null;
}

/**
 * Inserts a queued job unless the user already has `limit` jobs since
 * `since`. A per-user advisory lock makes concurrent uploads count each
 * other. Returns null when the limit is reached.
 */
export async function insertJobWithinLimit(
  values: typeof importJobs.$inferInsert,
  limit: number,
  since: Date,
): Promise<ImportJobRow | null> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`import-jobs:${values.userId}`}))`,
    );
    if ((await countJobsSince(values.userId, since, tx)) >= limit) {
      return null;
    }
    const [row] = await tx.insert(importJobs).values(values).returning();
    return row ?? null;
  });
}

export async function findJob(id: string): Promise<ImportJobRow | null> {
  const [row] = await db
    .select()
    .from(importJobs)
    .where(eq(importJobs.id, id))
    .limit(1);
  return row ?? null;
}

export async function listItems(jobId: string): Promise<ImportItemRow[]> {
  return db
    .select()
    .from(importItems)
    .where(eq(importItems.jobId, jobId))
    .orderBy(asc(importItems.position), asc(importItems.id));
}

export async function listJobsByUser(
  userId: string,
  page: number,
  pageSize: number,
): Promise<{ items: ImportJobRow[]; total: number }> {
  const where = eq(importJobs.userId, userId);
  const [items, totals] = await Promise.all([
    db
      .select()
      .from(importJobs)
      .where(where)
      .orderBy(desc(importJobs.createdAt), desc(importJobs.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ total: count() }).from(importJobs).where(where),
  ]);
  return { items, total: totals[0]?.total ?? 0 };
}

export type NewImportItem = typeof importItems.$inferInsert;

/** Rows per insert statement when saving a job's items. */
export const itemInsertChunkSize = 100;

/**
 * Moves a queued job to processing. Returns null when the job is not
 * queued (already taken, finished, or gone), so a message delivered twice
 * is processed once.
 */
export async function claimJob(jobId: string): Promise<ImportJobRow | null> {
  const [row] = await db
    .update(importJobs)
    .set({ status: "processing", error: null })
    .where(and(eq(importJobs.id, jobId), eq(importJobs.status, "queued")))
    .returning();
  return row ?? null;
}

/** Puts a processing job back in the queue for a retry. */
export async function releaseJob(jobId: string): Promise<void> {
  await db
    .update(importJobs)
    .set({ status: "queued" })
    .where(and(eq(importJobs.id, jobId), eq(importJobs.status, "processing")));
}

export async function failJob(jobId: string, error: string): Promise<void> {
  await db
    .update(importJobs)
    .set({ status: "failed", error })
    .where(and(eq(importJobs.id, jobId), eq(importJobs.status, "processing")));
}

/**
 * Replaces a processing job's items and moves it to review, in one
 * transaction: the items appear all at once or not at all, and a rerun
 * never duplicates them. Returns false, saving nothing, if the job is no
 * longer processing.
 */
export async function saveExtraction(
  jobId: string,
  items: NewImportItem[],
  columnMapping: ImportColumnMapping | null = null,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [job] = await tx
      .select({ status: importJobs.status })
      .from(importJobs)
      .where(eq(importJobs.id, jobId))
      .for("update");
    if (job?.status !== "processing") {
      return false;
    }

    await tx.delete(importItems).where(eq(importItems.jobId, jobId));
    for (let start = 0; start < items.length; start += itemInsertChunkSize) {
      await tx
        .insert(importItems)
        .values(items.slice(start, start + itemInsertChunkSize));
    }
    await tx
      .update(importJobs)
      .set({
        status: "review",
        totalItems: items.length,
        error: null,
        columnMapping,
      })
      .where(eq(importJobs.id, jobId));
    return true;
  });
}

/** A store's current products, for matching imported items to them. */
export async function listMatchableProducts(
  storeId: string,
): Promise<{ id: string; name: string; sku: string | null }[]> {
  return db
    .select({ id: products.id, name: products.name, sku: products.sku })
    .from(products)
    .where(and(eq(products.storeId, storeId), isNull(products.deletedAt)))
    .orderBy(asc(products.createdAt), asc(products.id));
}

/**
 * Jobs a restart left unfinished. Run before this process takes any job:
 * a job still marked processing was cut off, so it goes back to queued.
 */
export async function resetUnfinishedJobs(): Promise<ImportJobRow[]> {
  await db
    .update(importJobs)
    .set({ status: "queued" })
    .where(eq(importJobs.status, "processing"));
  return db
    .select()
    .from(importJobs)
    .where(inArray(importJobs.status, ["queued"]))
    .orderBy(asc(importJobs.createdAt));
}

export type MatchedProductSummary = {
  id: string;
  name: string;
  sku: string | null;
  category: string | null;
};

/**
 * Names, SKUs and category names of the store's products that items match,
 * for display.
 */
export async function findMatchedProducts(
  storeId: string,
  ids: string[],
): Promise<Map<string, MatchedProductSummary>> {
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await db
    .select({
      id: products.id,
      name: products.name,
      sku: products.sku,
      category: productCategories.name,
    })
    .from(products)
    .leftJoin(
      productCategories,
      and(
        eq(productCategories.id, products.categoryId),
        isNull(productCategories.deletedAt),
      ),
    )
    .where(
      and(
        eq(products.storeId, storeId),
        inArray(products.id, [...new Set(ids)]),
        isNull(products.deletedAt),
      ),
    );
  return new Map(rows.map((row) => [row.id, row]));
}

/**
 * Moves a job from one of `from` to `to`, and returns it; null when the job
 * was in another status, so concurrent requests change it once.
 */
export async function moveJob(
  jobId: string,
  from: ImportJobRow["status"][],
  to: ImportJobRow["status"],
): Promise<ImportJobRow | null> {
  const [row] = await db
    .update(importJobs)
    .set({ status: to, error: null })
    .where(and(eq(importJobs.id, jobId), inArray(importJobs.status, from)))
    .returning();
  return row ?? null;
}

export async function deleteJob(jobId: string): Promise<void> {
  await db.delete(importJobs).where(eq(importJobs.id, jobId));
}
