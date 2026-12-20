import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { AuthUser } from "../../auth/session.js";
import { db } from "../../db/client.js";
import {
  type Currency,
  maxProductVariants,
  products,
  productVariants,
} from "../../db/schema/catalog.js";
import {
  type ImportConfirmResult,
  importItems,
  importJobs,
} from "../../db/schema/imports.js";
import { ApiError } from "../../http/errors.js";
import { checkProductLimit, checkProductListsLimit } from "../plans/service.js";
import {
  categoryKey,
  findOrCreateCategories,
} from "../product-categories/repository.js";
import type { ProductImport } from "../products/schemas.js";
import { canManageStore } from "../stores/access.js";
import { findActiveStore } from "../stores/repository.js";
import {
  isVariantError,
  maxVariantNameLength,
  nameOutsideGroup,
  namesForManualGroup,
  productLevelFields,
  shareProductFields,
  variantErrors,
  variantKey,
} from "./grouping.js";
import { skuKey } from "./matching.js";
import type { ImportItemRow, ImportJobRow } from "./repository.js";
import type {
  ConfirmImportInput,
  EditImportItemInput,
  GroupImportItemsInput,
  UngroupImportItemsInput,
} from "./schemas.js";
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

    // In a group, the product's fields, action and match belong to every
    // item; price, stock and the variant name to this one.
    const members = item.groupId
      ? await tx
          .select()
          .from(importItems)
          .where(
            and(
              eq(importItems.jobId, job.id),
              eq(importItems.groupId, item.groupId),
            ),
          )
      : [item];

    const shared: Record<string, unknown> = {};
    const own: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input.data ?? {})) {
      if (value === undefined) {
        continue;
      }
      if ((productLevelFields as readonly string[]).includes(key)) {
        shared[key] = value;
      } else {
        own[key] = value;
      }
    }
    // A cleared category means none, not an empty name.
    if (typeof shared.category === "string") {
      shared.category =
        shared.category.trim() === "" ? null : shared.category.trim();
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

    for (const member of members) {
      const data: Record<string, unknown> = { ...member.data, ...shared };
      if (member.id === item.id) {
        Object.assign(data, own);
      }
      const variantName =
        member.id === item.id && input.variantName !== undefined
          ? input.variantName === null || input.variantName.trim() === ""
            ? null
            : input.variantName.trim()
          : member.variantName;
      if (variantName !== null && variantName.length > maxVariantNameLength) {
        throw new ApiError(
          400,
          "VALIDATION_ERROR",
          `El nombre de la variante puede tener hasta ${maxVariantNameLength} caracteres.`,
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
          variantName,
          valid: checked.valid,
          errors: errors.length > 0 ? errors : null,
        })
        .where(eq(importItems.id, member.id));
    }

    // The edit can create or clear a repeated SKU or variant name on other
    // items too.
    const refreshed = await refreshItemChecks(tx, job.id, storeCurrency);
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
 * Recomputes the checks that depend on other items, on every item of a
 * job: the repeated-SKU flag (among the items not marked `skip`, the first
 * product with a SKU keeps it and later ones are flagged; a group counts
 * once, by its first item) and the variant names of grouped items. Other
 * errors stay as they are. Rewrites only the items whose errors or
 * `valid` changed, and returns all items.
 */
async function refreshItemChecks(
  tx: Transaction,
  jobId: string,
  storeCurrency: Currency,
): Promise<ImportItemRow[]> {
  const items = await tx
    .select()
    .from(importItems)
    .where(eq(importItems.jobId, jobId))
    .orderBy(asc(importItems.position), asc(importItems.id));

  const variantProblems = variantErrors(items);
  const firstWithSku = new Map<string, number>();
  const countedGroups = new Set<string>();
  const result: ImportItemRow[] = [];
  for (const item of items) {
    const kept = (item.errors ?? []).filter(
      (error) => !isRepeatedSkuError(error) && !isVariantError(error),
    );
    const leads = item.groupId === null || !countedGroups.has(item.groupId);
    if (item.groupId !== null) {
      countedGroups.add(item.groupId);
    }
    const sku = item.action === "skip" || !leads ? null : skuKey(item.data);
    const first = sku === null ? undefined : firstWithSku.get(sku);
    if (sku !== null && first === undefined) {
      firstWithSku.set(sku, item.position);
    }

    const variantProblem = variantProblems.get(item.id) ?? [];
    const errors = [
      ...kept,
      ...(first === undefined ? [] : [repeatedSkuError(first)]),
      ...variantProblem,
    ];
    const valid =
      checkImportItem(item.data, storeCurrency).valid &&
      first === undefined &&
      variantProblem.length === 0;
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

/** The job's items with these ids; any id not in the job is refused. */
async function jobItems(
  tx: Transaction,
  jobId: string,
  itemIds: string[],
): Promise<ImportItemRow[]> {
  const ids = [...new Set(itemIds)];
  const rows = await tx
    .select()
    .from(importItems)
    .where(and(eq(importItems.jobId, jobId), inArray(importItems.id, ids)));
  if (rows.length !== ids.length) {
    const known = new Set(rows.map((row) => row.id));
    throw new ApiError(
      400,
      "UNKNOWN_ITEMS",
      "Some items are not part of this import.",
      { itemIds: ids.filter((id) => !known.has(id)) },
    );
  }
  return rows.sort(
    (a, b) => a.position - b.position || a.id.localeCompare(b.id),
  );
}

/**
 * Puts each item back as a product of its own: its variant goes back into
 * its name. Groups left with one item are dissolved too.
 */
async function separate(
  tx: Transaction,
  jobId: string,
  rows: ImportItemRow[],
  storeCurrency: Currency,
): Promise<void> {
  const touched = new Set<string>();
  for (const row of rows) {
    if (row.groupId === null) {
      continue;
    }
    touched.add(row.groupId);
    const data = {
      ...row.data,
      name: nameOutsideGroup(
        typeof row.data.name === "string" ? row.data.name : null,
        row.variantName,
      ),
    };
    const checked = checkImportItem(data, storeCurrency);
    const errors = describeItemErrors(data, checked.errors);
    await tx
      .update(importItems)
      .set({
        data,
        groupId: null,
        variantName: null,
        valid: checked.valid,
        errors: errors.length > 0 ? errors : null,
      })
      .where(eq(importItems.id, row.id));
  }
  for (const groupId of touched) {
    const left = await tx
      .select()
      .from(importItems)
      .where(
        and(eq(importItems.jobId, jobId), eq(importItems.groupId, groupId)),
      );
    if (left.length === 1) {
      await separate(tx, jobId, left, storeCurrency);
    }
  }
}

/**
 * Makes the chosen items one product with a variant each. They take the
 * first item's product fields, action and match (see `shareProductFields`);
 * an item already in another group leaves it, and a group left with one
 * item is dissolved. Variant names come from `namesForManualGroup`; a
 * missing or repeated one is flagged for the owner to fix.
 */
export async function groupItems(
  actor: AuthUser,
  jobId: string,
  input: GroupImportItemsInput,
): Promise<void> {
  await db.transaction(async (tx) => {
    const job = await lockOwnJob(tx, actor, jobId);
    requireReview(job);
    const storeCurrency = await storeCurrencyOf(job.storeId);
    const rows = await jobItems(tx, job.id, input.itemIds);
    if (rows.length < 2) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        "Elegí al menos dos productos para agrupar.",
      );
    }
    if (rows.length > maxProductVariants) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        `Un producto puede tener hasta ${maxProductVariants} variantes.`,
      );
    }

    const names = namesForManualGroup(
      rows.map((row) => ({
        name: typeof row.data.name === "string" ? row.data.name : null,
        variantName: row.variantName,
      })),
      input.name,
    );

    // Leaving their old groups first, so those can dissolve.
    const previous = new Set(
      rows.flatMap((row) => (row.groupId === null ? [] : [row.groupId])),
    );
    const lead = rows[0] as ImportItemRow;
    const groupId = randomUUID();
    const datas = shareProductFields(
      rows.map((row) => row.data),
      names.name,
    );
    for (const [index, row] of rows.entries()) {
      await tx
        .update(importItems)
        .set({
          data: datas[index] as Record<string, unknown>,
          groupId,
          variantName: names.variants[index] ?? null,
          action: lead.action === "skip" ? "create" : lead.action,
          matchedProductId:
            lead.action === "update" ? lead.matchedProductId : null,
        })
        .where(eq(importItems.id, row.id));
    }
    for (const old of previous) {
      const left = await tx
        .select()
        .from(importItems)
        .where(
          and(eq(importItems.jobId, job.id), eq(importItems.groupId, old)),
        );
      if (left.length === 1) {
        await separate(tx, job.id, left, storeCurrency);
      }
    }
    for (const row of rows) {
      const data = datas[rows.indexOf(row)] as Record<string, unknown>;
      const checked = checkImportItem(data, storeCurrency);
      const errors = describeItemErrors(data, checked.errors);
      await tx
        .update(importItems)
        .set({
          valid: checked.valid,
          errors: errors.length > 0 ? errors : null,
        })
        .where(eq(importItems.id, row.id));
    }
    await refreshItemChecks(tx, job.id, storeCurrency);
  });
}

/** Takes the chosen items out of their groups. */
export async function ungroupItems(
  actor: AuthUser,
  jobId: string,
  input: UngroupImportItemsInput,
): Promise<void> {
  await db.transaction(async (tx) => {
    const job = await lockOwnJob(tx, actor, jobId);
    requireReview(job);
    const storeCurrency = await storeCurrencyOf(job.storeId);
    const rows = await jobItems(tx, job.id, input.itemIds);
    await separate(tx, job.id, rows, storeCurrency);
    await refreshItemChecks(tx, job.id, storeCurrency);
  });
}

type VariantWrite = { name: string; price: number; stock: number | null };

type Write = {
  /** The first item of the product; conflicts are reported on it. */
  item: ImportItemRow;
  product: ProductImport;
  /** The product an update changes; null for a new product. */
  targetId: string | null;
  /** For a group of two or more valid items: a variant per item. */
  variants: VariantWrite[] | null;
};

/**
 * The products a confirm writes: one per item of its own, and one per
 * group, from the group's valid items. A group's product takes the first
 * item's fields and the lowest variant price as its price ("desde"), and
 * no stock of its own. A group with one valid item left is written as a
 * product of its own, its variant back in the name.
 */
export function planWrites(
  valid: { item: ImportItemRow; product: ProductImport }[],
): Write[] {
  type Entry = { item: ImportItemRow; product: ProductImport };
  // One slot per product, where its first item is in the file.
  const slots: Entry[][] = [];
  const groupSlot = new Map<string, Entry[]>();
  for (const entry of valid) {
    const groupId = entry.item.groupId;
    const slot = groupId === null ? undefined : groupSlot.get(groupId);
    if (slot) {
      slot.push(entry);
      continue;
    }
    const created = [entry];
    slots.push(created);
    if (groupId !== null) {
      groupSlot.set(groupId, created);
    }
  }

  return slots.map((members) => {
    members.sort((a, b) => a.item.position - b.item.position);
    const lead = members[0] as Entry;
    const targetId =
      lead.item.action === "update" ? lead.item.matchedProductId : null;
    if (members.length === 1) {
      return {
        item: lead.item,
        product:
          lead.item.groupId === null
            ? lead.product
            : {
                ...lead.product,
                name:
                  nameOutsideGroup(lead.product.name, lead.item.variantName) ??
                  lead.product.name,
              },
        targetId,
        variants: null,
      };
    }
    return {
      item: lead.item,
      product: {
        ...lead.product,
        price: Math.min(...members.map((m) => m.product.price)),
        stock: null,
      },
      targetId,
      variants: members.map((m) => ({
        name: (m.item.variantName ?? "").trim(),
        price: m.product.price,
        stock: m.product.stock,
      })),
    };
  });
}

/**
 * Writes a group's variants to a product: a variant with the same name
 * (ignoring case and accents) gets the new price and stock, others are
 * added after the product's own. Variants the import doesn't name are kept,
 * so carts holding them stay valid.
 */
async function mergeVariants(
  tx: Transaction,
  productId: string,
  variants: VariantWrite[],
): Promise<void> {
  const existing = await tx
    .select()
    .from(productVariants)
    .where(eq(productVariants.productId, productId))
    .orderBy(asc(productVariants.position));
  const byName = new Map(
    existing.map((variant) => [variantKey(variant.name), variant]),
  );
  let position =
    existing.reduce((max, variant) => Math.max(max, variant.position), -1) + 1;
  for (const variant of variants) {
    const same = byName.get(variantKey(variant.name));
    if (same) {
      await tx
        .update(productVariants)
        .set({
          price: variant.price,
          stock: variant.stock,
          updatedAt: new Date(),
        })
        .where(eq(productVariants.id, same.id));
      continue;
    }
    await tx.insert(productVariants).values({
      id: randomUUID(),
      productId,
      name: variant.name,
      price: variant.price,
      stock: variant.stock,
      position,
    });
    position += 1;
  }
}

/** How many variants a product has after `mergeVariants`. */
function mergedVariantCount(
  existing: string[],
  variants: VariantWrite[],
): number {
  const names = new Set(existing.map(variantKey));
  for (const variant of variants) {
    names.add(variantKey(variant.name));
  }
  return names.size;
}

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
 * Refuses a confirm whose products would have more variants than a
 * product holds or the owner's plan allows. For an update, the variants
 * the product keeps count too. The message names the product.
 */
async function checkVariantLimits(
  tx: Transaction,
  ownerUserId: string,
  writes: Write[],
): Promise<void> {
  const targets = writes.flatMap((write) =>
    write.variants !== null && write.targetId !== null ? [write.targetId] : [],
  );
  const existing = new Map<string, string[]>();
  if (targets.length > 0) {
    const rows = await tx
      .select({
        productId: productVariants.productId,
        name: productVariants.name,
      })
      .from(productVariants)
      .where(inArray(productVariants.productId, targets));
    for (const row of rows) {
      existing.set(row.productId, [
        ...(existing.get(row.productId) ?? []),
        row.name,
      ]);
    }
  }
  for (const write of writes) {
    if (write.variants === null) {
      continue;
    }
    const current =
      write.targetId === null ? [] : (existing.get(write.targetId) ?? []);
    const next = mergedVariantCount(current, write.variants);
    if (next > maxProductVariants) {
      throw new ApiError(
        409,
        "IMPORT_CONFLICTS",
        `“${write.product.name}” tendría ${next} variantes y un producto puede tener hasta ${maxProductVariants}. Separá algunas.`,
        {
          items: [
            {
              itemId: write.item.id,
              message: `Hasta ${maxProductVariants} variantes por producto.`,
            },
          ],
        },
      );
    }
    try {
      await checkProductListsLimit(
        ownerUserId,
        { variants: next },
        { images: 0, variants: current.length },
      );
    } catch (error) {
      if (error instanceof ApiError && error.code === "PLAN_LIMIT_REACHED") {
        throw new ApiError(
          error.status,
          error.code,
          `“${write.product.name}” tendría ${next} variantes. ${error.message} Separá algunas o omitilas.`,
          error.details,
        );
      }
      throw error;
    }
  }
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
      const valid: { item: ImportItemRow; product: ProductImport }[] = [];
      const variantProblems = variantErrors(items);
      for (const item of [...items].sort(
        (a, b) => a.position - b.position || a.id.localeCompare(b.id),
      )) {
        if ((chosen && !chosen.has(item.id)) || item.action === "skip") {
          result.skipped += 1;
          continue;
        }
        // Check the stored data again rather than trust the `valid` flag.
        const checked = checkImportItem(item.data, store.currency);
        if (!checked.valid || variantProblems.has(item.id)) {
          result.invalid += 1;
          continue;
        }
        valid.push({ item, product: checked.product });
      }
      const writes = planWrites(valid);

      const conflicts = await findConflicts(tx, job.storeId, writes);
      if (conflicts.length > 0) {
        throw new ApiError(
          409,
          "IMPORT_CONFLICTS",
          "Algunos productos no se pueden guardar así. Corregilos o marcalos para omitir.",
          { items: conflicts },
        );
      }

      // Updates are always allowed; new products must fit the plan, and
      // every product its variants.
      await checkProductLimit(
        job.storeId,
        store.ownerUserId,
        writes.filter((write) => write.targetId === null).length,
      );
      await checkVariantLimits(tx, store.ownerUserId, writes);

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

      const creates = writes
        .filter((write) => write.targetId === null)
        .map((write) => ({ ...write, id: randomUUID() }));
      for (
        let start = 0;
        start < creates.length;
        start += productInsertChunkSize
      ) {
        await tx.insert(products).values(
          creates
            .slice(start, start + productInsertChunkSize)
            .map(({ product, id }) => ({
              id,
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
      let variantsWritten = 0;
      const newVariants = creates.flatMap(({ id, variants }) =>
        (variants ?? []).map((variant, position) => ({
          id: randomUUID(),
          productId: id,
          name: variant.name,
          price: variant.price,
          stock: variant.stock,
          position,
        })),
      );
      for (
        let start = 0;
        start < newVariants.length;
        start += productInsertChunkSize
      ) {
        await tx
          .insert(productVariants)
          .values(newVariants.slice(start, start + productInsertChunkSize));
      }
      variantsWritten += newVariants.length;

      for (const { product, targetId, variants } of writes) {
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
            // With variants, each variant keeps the stock.
            ...(product.stock !== null &&
              variants === null && { stock: product.stock }),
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
        if (variants !== null) {
          await mergeVariants(tx, targetId, variants);
          variantsWritten += variants.length;
        }
        result.updated += 1;
      }

      if (variantsWritten > 0) {
        result.variants = variantsWritten;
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
