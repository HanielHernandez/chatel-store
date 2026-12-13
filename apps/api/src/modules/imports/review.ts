import { randomUUID } from "node:crypto";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { AuthUser } from "../../auth/session.js";
import { db } from "../../db/client.js";
import { type Currency, products } from "../../db/schema/catalog.js";
import {
  type ImportConfirmResult,
  importItems,
  importJobs,
} from "../../db/schema/imports.js";
import { ApiError } from "../../http/errors.js";
import { checkProductLimit } from "../plans/service.js";
import {
  categoryKey,
  findOrCreateCategories,
} from "../product-categories/repository.js";
import type { ProductImport } from "../products/schemas.js";
import { canManageStore } from "../stores/access.js";
import { findActiveStore } from "../stores/repository.js";
import { skuKey } from "./matching.js";
import type { ImportItemRow, ImportJobRow } from "./repository.js";
import type { ConfirmImportInput, EditImportItemInput } from "./schemas.js";
import {
  checkImportItem,
  describeItemErrors,
  isRepeatedSkuError,
  repeatedSkuError,
} from "./validation.js";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Rows per insert statement when creating products. */
const productInsertChunkSize = 100;

function notFound(): ApiError {
  return new ApiError(404, "NOT_FOUND", "Import was not found.");
}

/**
 * Locks the actor's job until the transaction ends, so edits and confirms
 * of one job run one at a time. Someone else's job answers like a missing
 * one.
 */
async function lockOwnJob(
  tx: Transaction,
  actor: AuthUser,
  jobId: string,
): Promise<ImportJobRow> {
  const [job] = await tx
    .select()
    .from(importJobs)
    .where(eq(importJobs.id, jobId))
    .for("update");
  if (!job || job.userId !== actor.id) {
    throw notFound();
  }
  return job;
}

function requireReview(job: ImportJobRow): void {
  if (job.status !== "review") {
    throw new ApiError(
      409,
      "IMPORT_NOT_IN_REVIEW",
      job.status === "completed"
        ? "Esta importación ya fue confirmada."
        : "Esta importación todavía no está lista para revisar.",
      { status: job.status },
    );
  }
}

/** A product of the job's store that is not deleted, or null. */
async function findStoreProduct(
  tx: Transaction,
  storeId: string,
  productId: string,
): Promise<string | null> {
  const [row] = await tx
    .select({ id: products.id })
    .from(products)
    .where(
      and(
        eq(products.id, productId),
        eq(products.storeId, storeId),
        isNull(products.deletedAt),
      ),
    );
  return row?.id ?? null;
}

/**
 * Applies an owner's edit to an item in review and checks it again: data
 * keys sent replace the stored ones, and `valid` and `errors` are worked
 * out afresh. An `update` item must point at one of the store's products.
 */
export async function editImportItem(
  actor: AuthUser,
  jobId: string,
  itemId: string,
  input: EditImportItemInput,
): Promise<ImportItemRow> {
  return db.transaction(async (tx) => {
    const job = await lockOwnJob(tx, actor, jobId);
    requireReview(job);
    const storeCurrency = await storeCurrencyOf(job.storeId);

    const [item] = await tx
      .select()
      .from(importItems)
      .where(and(eq(importItems.id, itemId), eq(importItems.jobId, job.id)));
    if (!item) {
      throw new ApiError(404, "NOT_FOUND", "Import item was not found.");
    }

    const data: Record<string, unknown> = { ...item.data };
    for (const [key, value] of Object.entries(input.data ?? {})) {
      if (value !== undefined) {
        data[key] = value;
      }
    }
    // A cleared category means none, not an empty name.
    if (typeof data.category === "string") {
      data.category = data.category.trim() === "" ? null : data.category.trim();
    }

    const action = input.action ?? item.action;
    let matchedProductId = item.matchedProductId;
    if (input.matchedProductId !== undefined) {
      matchedProductId =
        input.matchedProductId === null
          ? null
          : await findStoreProduct(tx, job.storeId, input.matchedProductId);
      if (input.matchedProductId !== null && matchedProductId === null) {
        throw new ApiError(
          400,
          "PRODUCT_NOT_FOUND",
          "Ese producto no existe en tu tienda.",
        );
      }
    } else if (matchedProductId !== null) {
      // The product may have been deleted since extraction.
      matchedProductId = await findStoreProduct(
        tx,
        job.storeId,
        matchedProductId,
      );
    }
    if (action === "create") {
      matchedProductId = null;
    }
    if (action === "update" && matchedProductId === null) {
      throw new ApiError(
        400,
        "MATCH_REQUIRED",
        "Elegí el producto de tu tienda que este elemento actualiza.",
      );
    }

    const checked = checkImportItem(data, storeCurrency);
    const errors = describeItemErrors(data, checked.errors);

    await tx
      .update(importItems)
      .set({
        data,
        action,
        matchedProductId,
        valid: checked.valid,
        errors: errors.length > 0 ? errors : null,
      })
      .where(eq(importItems.id, item.id));

    // The edit can create or clear a repeated SKU on other items too.
    const refreshed = await refreshRepeatedSkus(tx, job.id, storeCurrency);
    const updated = refreshed.find((row) => row.id === item.id);
    if (!updated) {
      throw notFound();
    }
    return updated;
  });
}

/** The store's currency; NIO if the store is gone (the import then fails its checks anyway). */
async function storeCurrencyOf(storeId: string): Promise<Currency> {
  return (await findActiveStore(storeId))?.currency ?? "NIO";
}

/**
 * Recomputes the repeated-SKU flag on every item of a job: among the items
 * not marked `skip`, the first with a SKU keeps it and later ones are
 * flagged. Other errors stay as they are. Rewrites only the items whose
 * flag or `valid` changed, and returns all items.
 */
async function refreshRepeatedSkus(
  tx: Transaction,
  jobId: string,
  storeCurrency: Currency,
): Promise<ImportItemRow[]> {
  const items = await tx
    .select()
    .from(importItems)
    .where(eq(importItems.jobId, jobId))
    .orderBy(asc(importItems.position), asc(importItems.id));

  const firstWithSku = new Map<string, number>();
  const result: ImportItemRow[] = [];
  for (const item of items) {
    const kept = (item.errors ?? []).filter(
      (error) => !isRepeatedSkuError(error),
    );
    const sku = item.action === "skip" ? null : skuKey(item.data);
    const first = sku === null ? undefined : firstWithSku.get(sku);
    if (sku !== null && first === undefined) {
      firstWithSku.set(sku, item.position);
    }

    const errors =
      first === undefined ? kept : [...kept, repeatedSkuError(first)];
    const valid =
      checkImportItem(item.data, storeCurrency).valid && first === undefined;
    const nextErrors = errors.length > 0 ? errors : null;

    if (
      valid === item.valid &&
      JSON.stringify(nextErrors) === JSON.stringify(item.errors)
    ) {
      result.push(item);
      continue;
    }
    const [updated] = await tx
      .update(importItems)
      .set({ valid, errors: nextErrors })
      .where(eq(importItems.id, item.id))
      .returning();
    result.push(updated ?? item);
  }
  return result;
}

type Write = {
  item: ImportItemRow;
  product: ProductImport;
  /** The product an update changes; null for a new product. */
  targetId: string | null;
};

/**
 * Items that can't be written as they are: an update whose product is
 * gone, or a SKU that another product of the store, or another item of
 * this confirm, already uses.
 */
async function findConflicts(
  tx: Transaction,
  storeId: string,
  writes: Write[],
): Promise<{ itemId: string; message: string }[]> {
  const current = await tx
    .select({ id: products.id, sku: products.sku })
    .from(products)
    .where(and(eq(products.storeId, storeId), isNull(products.deletedAt)));
  const live = new Set(current.map((product) => product.id));
  const skuOwner = new Map<string, string>();
  for (const product of current) {
    if (product.sku) {
      skuOwner.set(product.sku.trim().toLowerCase(), product.id);
    }
  }

  const conflicts: { itemId: string; message: string }[] = [];
  const claimed = new Map<string, string>();
  for (const write of writes) {
    if (write.targetId !== null && !live.has(write.targetId)) {
      conflicts.push({
        itemId: write.item.id,
        message: "El producto que este elemento actualizaba ya no existe.",
      });
      continue;
    }
    const sku = write.product.sku?.trim().toLowerCase();
    if (!sku) {
      continue;
    }
    const owner = skuOwner.get(sku);
    if (claimed.has(sku) || (owner !== undefined && owner !== write.targetId)) {
      conflicts.push({
        itemId: write.item.id,
        message: `Otro producto ya usa el código ${write.product.sku}.`,
      });
      continue;
    }
    claimed.set(sku, write.item.id);
  }
  return conflicts;
}

function isUniqueViolation(error: unknown): boolean {
  for (let current = error; current; ) {
    if (
      typeof current === "object" &&
      "code" in current &&
      current.code === "23505"
    ) {
      return true;
    }
    current =
      typeof current === "object" && "cause" in current
        ? current.cause
        : undefined;
  }
  return false;
}

/**
 * Turns the chosen items of a job in review into products of its store, in
 * one transaction, and completes the job. Only name, description, price,
 * currency, SKU, stock and category are written, from data validated again
 * here; whatever else an item holds is ignored. A category the store doesn't
 * have yet is created, once per name, ignoring case and accents. An update
 * that names a category replaces the product's; one that names none keeps
 * it. Confirming is the owner's review, so every
 * product written, new or updated, becomes ACTIVE; a valid item always has
 * the price an active product needs. Repeating the call returns the first
 * result without writing anything.
 */
export async function confirmImport(
  actor: AuthUser,
  jobId: string,
  input: ConfirmImportInput,
): Promise<ImportConfirmResult> {
  try {
    return await db.transaction(async (tx) => {
      const job = await lockOwnJob(tx, actor, jobId);
      if (job.status === "completed" && job.confirmResult) {
        return job.confirmResult;
      }
      requireReview(job);

      // The owner may have lost the store since uploading.
      const store = await findActiveStore(job.storeId);
      if (!store || !canManageStore(actor, store.ownerUserId)) {
        throw new ApiError(
          403,
          "FORBIDDEN",
          "You cannot import products into this store.",
        );
      }

      const items = await tx
        .select()
        .from(importItems)
        .where(eq(importItems.jobId, job.id));

      const chosen = input.itemIds ? new Set(input.itemIds) : null;
      if (chosen) {
        const known = new Set(items.map((item) => item.id));
        const unknown = [...chosen].filter((id) => !known.has(id));
        if (unknown.length > 0) {
          throw new ApiError(
            400,
            "UNKNOWN_ITEMS",
            "Some items are not part of this import.",
            { itemIds: unknown },
          );
        }
      }

      const result: ImportConfirmResult = {
        created: 0,
        updated: 0,
        skipped: 0,
        invalid: 0,
      };
      const writes: Write[] = [];
      for (const item of items) {
        if ((chosen && !chosen.has(item.id)) || item.action === "skip") {
          result.skipped += 1;
          continue;
        }
        // Check the stored data again rather than trust the `valid` flag.
        const checked = checkImportItem(item.data, store.currency);
        if (!checked.valid) {
          result.invalid += 1;
          continue;
        }
        writes.push({
          item,
          product: checked.product,
          targetId: item.action === "update" ? item.matchedProductId : null,
        });
      }

      const conflicts = await findConflicts(tx, job.storeId, writes);
      if (conflicts.length > 0) {
        throw new ApiError(
          409,
          "IMPORT_CONFLICTS",
          "Algunos productos no se pueden guardar así. Corregilos o marcalos para omitir.",
          { items: conflicts },
        );
      }

      // Updates are always allowed; new products must fit the plan.
      await checkProductLimit(
        job.storeId,
        store.ownerUserId,
        writes.filter((write) => write.targetId === null).length,
      );

      const { ids: categoryIds, created: categoriesCreated } =
        await findOrCreateCategories(
          tx,
          job.storeId,
          writes.flatMap(({ product }) =>
            product.category ? [product.category] : [],
          ),
        );
      const categoryIdOf = (product: ProductImport): string | null =>
        product.category
          ? (categoryIds.get(categoryKey(product.category)) ?? null)
          : null;
      result.categoriesCreated = categoriesCreated;

      const creates = writes.filter((write) => write.targetId === null);
      for (
        let start = 0;
        start < creates.length;
        start += productInsertChunkSize
      ) {
        await tx.insert(products).values(
          creates
            .slice(start, start + productInsertChunkSize)
            .map(({ product }) => ({
              id: randomUUID(),
              storeId: job.storeId,
              name: product.name,
              description: product.description,
              price: product.price,
              currency: product.currency,
              sku: product.sku,
              stock: product.stock,
              categoryId: categoryIdOf(product),
              status: "ACTIVE" as const,
            })),
        );
      }
      result.created = creates.length;

      for (const { product, targetId } of writes) {
        if (targetId === null) {
          continue;
        }
        // A value the import did not have keeps the product's own.
        await tx
          .update(products)
          .set({
            name: product.name,
            price: product.price,
            currency: product.currency,
            status: "ACTIVE",
            ...(product.description !== null && {
              description: product.description,
            }),
            ...(product.sku !== null && { sku: product.sku }),
            ...(product.stock !== null && { stock: product.stock }),
            ...(product.category !== null && {
              categoryId: categoryIdOf(product),
            }),
          })
          .where(
            and(
              eq(products.id, targetId),
              eq(products.storeId, job.storeId),
              isNull(products.deletedAt),
            ),
          );
        result.updated += 1;
      }

      await tx
        .update(importJobs)
        .set({ status: "completed", confirmResult: result })
        .where(eq(importJobs.id, job.id));
      return result;
    });
  } catch (error) {
    // Another product took a SKU between our check and the write.
    if (isUniqueViolation(error)) {
      throw new ApiError(
        409,
        "IMPORT_CONFLICTS",
        "Otro producto ya usa uno de estos códigos. Revisá los códigos y volvé a confirmar.",
      );
    }
    throw error;
  }
}
