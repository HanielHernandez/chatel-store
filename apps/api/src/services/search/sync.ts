import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";
import type { EnqueuedTask } from "meilisearch";
import { db } from "../../db/client.js";
import {
  productCategories,
  products,
  stores,
} from "../../db/schema/catalog.js";
import { searchOutbox } from "../../db/schema/search.js";
import { indexName, searchClient } from "./client.js";
import {
  ensureProductIndex,
  type ProductSearchDocument,
  productIndex,
  sortKey,
} from "./products.js";

/** Outbox rows taken per round. */
const batchSize = 500;
/** Products loaded and sent to Meilisearch per request. */
const chunkSize = 1_000;

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

function chunks<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    result.push(items.slice(start, start + size));
  }
  return result;
}

/** The products a batch of outbox rows touches, categories and stores expanded. */
async function affectedProductIds(
  tx: Transaction,
  rows: { entity: string; entity_id: string }[],
): Promise<string[]> {
  const ids = new Set<string>();
  const categoryIds: string[] = [];
  const storeIds: string[] = [];
  for (const row of rows) {
    if (row.entity === "product") {
      ids.add(row.entity_id);
    } else if (row.entity === "category") {
      categoryIds.push(row.entity_id);
    } else if (row.entity === "store") {
      storeIds.push(row.entity_id);
    }
  }
  if (categoryIds.length > 0) {
    const found = await tx
      .select({ id: products.id })
      .from(products)
      .where(inArray(products.categoryId, categoryIds));
    for (const { id } of found) {
      ids.add(id);
    }
  }
  if (storeIds.length > 0) {
    const found = await tx
      .select({ id: products.id })
      .from(products)
      .where(inArray(products.storeId, storeIds));
    for (const { id } of found) {
      ids.add(id);
    }
  }
  return [...ids];
}

/**
 * The search documents of the products in `ids` that are public now. The
 * others (drafts, archived, deleted, in a deleted store, or gone) must be
 * removed from the index.
 */
async function publicDocuments(
  tx: Transaction,
  ids: string[],
): Promise<ProductSearchDocument[]> {
  const rows = await tx
    .select({
      id: products.id,
      storeId: products.storeId,
      storeName: stores.name,
      storeSlug: stores.slug,
      storeCategoryId: stores.categoryId,
      categoryId: productCategories.id,
      categoryName: productCategories.name,
      name: products.name,
      description: products.description,
      sku: products.sku,
      price: products.price,
      currency: products.currency,
      imageUrl: products.imageUrl,
      createdAt: products.createdAt,
      updatedAt: products.updatedAt,
    })
    .from(products)
    .innerJoin(stores, eq(stores.id, products.storeId))
    .leftJoin(
      productCategories,
      and(
        eq(productCategories.id, products.categoryId),
        isNull(productCategories.deletedAt),
      ),
    )
    .where(
      and(
        inArray(products.id, ids),
        eq(products.status, "ACTIVE"),
        isNull(products.deletedAt),
        isNull(stores.deletedAt),
      ),
    );
  return rows.map((row) => ({
    ...row,
    nameSort: sortKey(row.name),
    createdAt: row.createdAt.getTime(),
    updatedAt: row.updatedAt.getTime(),
  }));
}

/**
 * Applies up to one batch of outbox rows to the search index. The rows are
 * deleted in the same transaction, after Meilisearch accepted the changes:
 * if it is down, the transaction rolls back and the rows wait for the next
 * round. Workers on several servers skip each other's rows.
 */
export async function processSearchOutbox(): Promise<{
  processed: number;
  tasks: EnqueuedTask[];
}> {
  return db.transaction(async (tx) => {
    const claimed = await tx.execute<{ entity: string; entity_id: string }>(
      sql`delete from ${searchOutbox}
          where ${searchOutbox.id} in (
            select ${searchOutbox.id} from ${searchOutbox}
            order by ${searchOutbox.id}
            limit ${batchSize}
            for update skip locked
          )
          returning ${searchOutbox.entity} as entity,
                    ${searchOutbox.entityId} as entity_id`,
    );
    if (claimed.rows.length === 0) {
      return { processed: 0, tasks: [] };
    }

    const index = productIndex();
    const tasks: EnqueuedTask[] = [];
    const ids = await affectedProductIds(tx, claimed.rows);
    for (const part of chunks(ids, chunkSize)) {
      const documents = await publicDocuments(tx, part);
      const shown = new Set(documents.map((document) => document.id));
      const hidden = part.filter((id) => !shown.has(id));
      if (documents.length > 0) {
        tasks.push(await index.addDocuments(documents, { primaryKey: "id" }));
      }
      if (hidden.length > 0) {
        tasks.push(await index.deleteDocuments(hidden));
      }
    }
    return { processed: claimed.rows.length, tasks };
  });
}

/**
 * Applies every outbox row, including rows another worker holds, and waits
 * until Meilisearch has indexed them. For tests and the reindex command.
 */
export async function drainSearchOutbox(): Promise<void> {
  for (;;) {
    const { processed, tasks } = await processSearchOutbox();
    await searchClient.tasks.waitForTasks(tasks.map((task) => task.taskUid));
    if (processed > 0) {
      continue;
    }
    // Rows another worker took stay visible here until it commits.
    const [left] = await db.select({ total: count() }).from(searchOutbox);
    if ((left?.total ?? 0) === 0) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const pending = await searchClient.tasks.getTasks({
    indexUids: [indexName("products")],
    statuses: ["enqueued", "processing"],
  });
  await searchClient.tasks.waitForTasks(
    pending.results.map((task) => task.uid),
  );
}

/**
 * Keeps the search index in step with the database: applies the outbox
 * every `intervalMs`, and backs off while Meilisearch is unreachable.
 * Returns a function that stops it.
 */
export function startSearchSync({
  intervalMs = 1_000,
  retryMs = 15_000,
}: {
  intervalMs?: number;
  retryMs?: number;
} = {}): () => void {
  let stopped = false;
  let ready = false;
  let failing = false;

  async function tick() {
    let delay = intervalMs;
    try {
      if (!ready) {
        await ensureProductIndex();
        ready = true;
      }
      let result: Awaited<ReturnType<typeof processSearchOutbox>>;
      do {
        result = await processSearchOutbox();
      } while (result.processed === batchSize && !stopped);
      if (failing) {
        console.log("Search sync recovered.");
        failing = false;
      }
    } catch (error) {
      delay = retryMs;
      // Log once per outage, not every round.
      if (!failing) {
        console.error(
          "Search sync failed, retrying:",
          error instanceof Error ? error.message : "unknown error",
        );
        failing = true;
      }
    } finally {
      if (!stopped) {
        // unref: the sync never keeps the process alive by itself.
        setTimeout(tick, delay).unref();
      }
    }
  }

  void tick();
  return () => {
    stopped = true;
  };
}

/**
 * Rebuilds the product index from the database: applies the settings,
 * removes every document, queues every product and waits until it is done.
 */
export async function reindexAllProducts(): Promise<number> {
  await ensureProductIndex();
  await productIndex().deleteAllDocuments().waitTask();
  const result = await db.execute(
    sql`insert into ${searchOutbox} (entity, entity_id)
        select 'product', ${products.id} from ${products}`,
  );
  await drainSearchOutbox();
  return result.rowCount ?? 0;
}
