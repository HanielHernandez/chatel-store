import { randomUUID } from "node:crypto";
import {
  type Currency,
  maxProductCategories,
} from "../../db/schema/catalog.js";
import type {
  ImportColumnMapping,
  ImportJobKind,
} from "../../db/schema/imports.js";
import { categorizeProducts } from "../../lib/ai/categorize-products.js";
import type { AiEnv } from "../../lib/ai/client.js";
import { AiExtractionError } from "../../lib/ai/errors.js";
import { extractProductsFromImage } from "../../lib/ai/extract-products.js";
import { SheetImportError } from "../../lib/import/errors.js";
import {
  extractProductsFromSheet,
  type SheetExtraction,
} from "../../lib/import/extract-products-from-sheet.js";
import type { FieldIssue } from "../../lib/import/normalize.js";
import {
  importStorageFor,
  type PrivateFileStorage,
} from "../../services/file-storage/private.js";
import {
  categoryKey,
  listStoreCategories,
} from "../product-categories/repository.js";
import { findActiveStore } from "../stores/repository.js";
import { detectImportFile, mimeForStoredFile } from "./file-type.js";
import { groupCandidates, variantErrors } from "./grouping.js";
import { type MatchableProduct, productMatcher, skuKey } from "./matching.js";
import type {
  ImportJobContext,
  ImportJobHandler,
  ImportJobMessage,
  ImportJobResult,
  ImportQueue,
} from "./queue.js";
import {
  claimJob,
  failJob,
  findStaleJobs,
  type ImportJobRow,
  listMatchableProducts,
  type NewImportItem,
  releaseJob,
  resetUnfinishedJobs,
  saveExtraction,
} from "./repository.js";
import {
  checkImportItem,
  describeItemErrors,
  repeatedSkuError,
} from "./validation.js";

export const maxImportAttempts = 3;

/** 30 s, then 60 s, then 120 s, each with up to 20% jitter. */
export function retryDelayMs(attempt: number, random = Math.random): number {
  const base = 30_000 * 2 ** (attempt - 1);
  return Math.round(base * (1 + 0.2 * random()));
}

export type ImportProcessorDeps = {
  env: AiEnv;
  storage?: Pick<PrivateFileStorage, "get">;
  extractImage?: (
    env: AiEnv,
    bytes: Uint8Array,
    mime: string,
    options: { categories: string[] },
  ) => Promise<unknown[]>;
  extractSheet?: (env: AiEnv, bytes: Uint8Array) => Promise<SheetExtraction>;
  /**
   * The category of each sheet product that has none, or null when it is
   * doubtful. Called only when ANTHROPIC_API_KEY is set; a failure leaves
   * the products without a category instead of failing the import.
   */
  categorize?: (
    env: AiEnv,
    products: { name: string; description?: string | null }[],
    options: { categories: string[] },
  ) => Promise<(string | null)[]>;
  retryDelay?: (attempt: number) => number;
};

/** One product candidate before validation, from either extractor. */
type Candidate = {
  data: Record<string, unknown>;
  sourceRow: number | null;
  issues: FieldIssue[];
  /** A group the image model reported, local to this extraction. */
  groupKey?: string | null;
  variantName?: string | null;
  /** The sheet's variant column value, when the sheet has one. */
  variantCell?: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Fills in the store's currency when the file states none. A currency the
 * file names is kept, so one that is not the store's is flagged, and one we
 * don't accept keeps its error. The owner still reviews every item.
 */
function withDefaultCurrency(
  candidate: Candidate,
  storeCurrency: Currency,
): Candidate {
  const { currency } = candidate.data;
  const stated =
    (typeof currency === "string" && currency.trim() !== "") ||
    (currency !== undefined &&
      currency !== null &&
      typeof currency !== "string");
  const rejected = candidate.issues.some((issue) => issue.field === "currency");
  if (stated || rejected) {
    return candidate;
  }
  return {
    ...candidate,
    data: { ...candidate.data, currency: storeCurrency },
  };
}

/**
 * Writes a category the store already has the way the store spells it, so
 * "bebidas" from a file shows as the store's "Bebidas". Other names stay as
 * extracted; confirming the import creates them.
 */
function withStoreCategory(
  candidate: Candidate,
  storeCategories: Map<string, string>,
): Candidate {
  const { category } = candidate.data;
  if (typeof category !== "string" || category.trim() === "") {
    return candidate;
  }
  const name = storeCategories.get(categoryKey(category)) ?? category.trim();
  return { ...candidate, data: { ...candidate.data, category: name } };
}

function textOf(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

/**
 * Fills in a category for the candidates that have a name and no category,
 * from what the model judges each product to be. Products it is unsure of
 * stay without one, for the owner to assign. New names are capped so the
 * store stays within `maxProductCategories` when the import is confirmed:
 * the least used new names are dropped first.
 */
export async function withPerceivedCategories(
  candidates: Candidate[],
  storeCategories: string[],
  categorize: (
    products: { name: string; description?: string | null }[],
    categories: string[],
  ) => Promise<(string | null)[]>,
): Promise<Candidate[]> {
  const pending = candidates.flatMap((candidate, index) => {
    const name = textOf(candidate.data.name);
    return name !== null && textOf(candidate.data.category) === null
      ? [{ index, name, description: textOf(candidate.data.description) }]
      : [];
  });
  if (pending.length === 0) {
    return candidates;
  }
  const assigned = await categorize(
    pending.map(({ name, description }) => ({ name, description })),
    storeCategories,
  );

  // Every category name the import would leave the store with.
  const existing = new Set(storeCategories.map(categoryKey));
  const fromFile = new Set(
    candidates.flatMap((candidate) => {
      const name = textOf(candidate.data.category);
      return name === null ? [] : [categoryKey(name)];
    }),
  );
  const used = new Map<string, number>();
  for (const name of assigned) {
    if (name !== null) {
      const key = categoryKey(name);
      used.set(key, (used.get(key) ?? 0) + 1);
    }
  }
  const room = Math.max(
    0,
    maxProductCategories - new Set([...existing, ...fromFile]).size,
  );
  const allowed = new Set([
    ...existing,
    ...fromFile,
    ...[...used.entries()]
      .filter(([key]) => !existing.has(key) && !fromFile.has(key))
      .sort((a, b) => b[1] - a[1])
      .slice(0, room)
      .map(([key]) => key),
  ]);

  const result = [...candidates];
  pending.forEach(({ index }, position) => {
    const name = assigned[position] ?? null;
    if (name !== null && allowed.has(categoryKey(name))) {
      const candidate = result[index] as Candidate;
      result[index] = {
        ...candidate,
        data: { ...candidate.data, category: name },
      };
    }
  });
  return result;
}

/**
 * Validates candidates, groups the ones that are variants of one product
 * (see grouping.ts), and matches them to the store's products and
 * categories. A group is matched once, by its product name and code, and
 * all its items take that match. Invalid items are kept, with their
 * errors, for the owner to fix.
 */
export function buildItems(
  jobId: string,
  candidates: Candidate[],
  products: MatchableProduct[],
  categories: string[] = [],
  storeCurrency: Currency = "NIO",
): NewImportItem[] {
  const match = productMatcher(products);
  const firstWithSku = new Map<string, number>();
  const storeCategories = new Map(
    categories.map((name) => [categoryKey(name), name]),
  );

  const prepared = candidates.map((original) =>
    withStoreCategory(
      withDefaultCurrency(original, storeCurrency),
      storeCategories,
    ),
  );
  const grouped = groupCandidates(prepared, () => randomUUID());
  const groupMatch = new Map<string, ReturnType<typeof match>>();
  const ids = grouped.map(() => randomUUID());

  const variantProblems = variantErrors(
    grouped.map((candidate, position) => ({
      id: ids[position] as string,
      groupId: candidate.groupKey,
      variantName: candidate.variantName,
      position,
      action: "create",
    })),
  );

  return grouped.map((candidate, position) => {
    const checked = checkImportItem(candidate.data, storeCurrency);
    const errors = describeItemErrors(
      candidate.data,
      checked.errors,
      candidate.issues,
    );
    const id = ids[position] as string;
    const variantProblem = variantProblems.get(id) ?? [];
    errors.push(...variantProblem);

    // Two products with one SKU would both create, or both update, the
    // same product: keep the first and flag the rest. A group's items
    // share their product's code, so only its first item counts.
    const leads =
      candidate.groupKey === null || !groupMatch.has(candidate.groupKey);
    const sku = leads ? skuKey(candidate.data) : null;
    const first = sku === null ? undefined : firstWithSku.get(sku);
    if (sku !== null && first === undefined) {
      firstWithSku.set(sku, position);
    } else if (first !== undefined) {
      errors.push(repeatedSkuError(first));
    }

    let matched = candidate.groupKey
      ? groupMatch.get(candidate.groupKey)
      : undefined;
    if (!matched) {
      matched = match(candidate.data);
      if (candidate.groupKey) {
        groupMatch.set(candidate.groupKey, matched);
      }
    }
    return {
      id,
      jobId,
      data: candidate.data,
      valid:
        checked.valid && first === undefined && variantProblem.length === 0,
      errors: errors.length > 0 ? errors : null,
      action: matched.action,
      matchedProductId: matched.matchedProductId,
      position,
      sourceRow: candidate.sourceRow,
      groupId: candidate.groupKey,
      variantName: candidate.variantName,
    };
  });
}

/** Whether trying the same job again may succeed. */
function isRetryable(error: unknown): boolean {
  if (error instanceof AiExtractionError || error instanceof SheetImportError) {
    return error.retryable;
  }
  // Storage or database trouble is usually passing.
  return true;
}

/** What the owner reads about a failed import. Never the file's contents. */
export function failureMessage(error: unknown): string {
  if (error instanceof SheetImportError) {
    return error.message;
  }
  if (error instanceof AiExtractionError) {
    switch (error.code) {
      case "IMAGE_TOO_LARGE":
        return "La imagen es demasiado grande para leerla. Subí una versión de menos de 7 MB.";
      case "UNSUPPORTED_IMAGE":
        return "No pudimos abrir la imagen. Subila en JPG, PNG, WebP o GIF.";
      case "REFUSED":
        return "No pudimos leer productos en este archivo.";
      case "TRUNCATED":
        return "La imagen tiene demasiados productos para leerlos de una vez. Dividila en varias imágenes.";
      case "INVALID_OUTPUT":
        return "No pudimos interpretar los productos del archivo. Probá subirlo de nuevo.";
      case "NOT_CONFIGURED":
        return "La lectura de archivos no está disponible en este momento.";
      default:
        if (error.retryable) {
          return "El servicio de lectura no respondió. Probá subir el archivo de nuevo más tarde.";
        }
    }
  }
  return "No pudimos procesar el archivo. Probá subirlo de nuevo.";
}

/** What an extractor found: the candidates, and for a sheet, its columns. */
type Extraction = {
  candidates: Candidate[];
  columnMapping: ImportColumnMapping | null;
};

/**
 * Gives sheet rows without a category one the model perceives. The image
 * model does this itself while reading the image. Never fails the import:
 * a model error leaves the rows as they are.
 */
async function categorizeSheet(
  candidates: Candidate[],
  categories: string[],
  deps: Pick<ProcessorDeps, "env" | "categorize">,
): Promise<Candidate[]> {
  if (!deps.categorize) {
    return candidates;
  }
  const categorize = deps.categorize;
  try {
    return await withPerceivedCategories(
      candidates,
      categories,
      (products, existing) =>
        categorize(deps.env, products, { categories: existing }),
    );
  } catch (error) {
    const code =
      error instanceof AiExtractionError
        ? error.code
        : error instanceof Error
          ? error.name
          : "unknown";
    console.warn(`Import categorization failed (${code}); skipped.`);
    return candidates;
  }
}

/**
 * One product the image model reported, as candidates: itself, or one per
 * variant when it reported variants. Each variant takes the product's
 * fields and its own name, price and stock; a missing variant price is the
 * product's. A single variant is not a choice: it goes back into the name.
 * `groupCandidates` checks the groups again before keeping them.
 */
export function imageCandidates(product: unknown, index: number): Candidate[] {
  if (!isRecord(product)) {
    return [{ data: {}, sourceRow: null, issues: [] }];
  }
  const { variants, ...data } = product;
  const list = Array.isArray(variants) ? variants.filter(isRecord) : [];
  if (list.length === 0) {
    return [{ data, sourceRow: null, issues: [] }];
  }
  const own = (variant: Record<string, unknown>) => ({
    ...data,
    ...(variant.price !== undefined && { price: variant.price }),
    ...(variant.stock !== undefined && { stock: variant.stock }),
    ...(variant.sku !== undefined && { sku: variant.sku }),
  });
  if (list.length === 1) {
    const variant = list[0] as Record<string, unknown>;
    const name = textOf(data.name);
    const option = textOf(variant.name);
    return [
      {
        data: {
          ...own(variant),
          name: name && option ? `${name} ${option}` : (name ?? option),
        },
        sourceRow: null,
        issues: [],
      },
    ];
  }
  return list.map((variant) => ({
    data: own(variant),
    sourceRow: null,
    issues: [],
    groupKey: `image-${index}`,
    variantName: textOf(variant.name),
  }));
}

type ProcessorDeps = Required<
  Omit<ImportProcessorDeps, "retryDelay" | "storage" | "categorize">
> &
  Pick<ImportProcessorDeps, "categorize">;

async function extract(
  job: ImportJobRow,
  message: ImportJobMessage,
  bytes: Uint8Array,
  categories: string[],
  deps: ProcessorDeps,
): Promise<Extraction> {
  if (job.kind === "image") {
    // Trust the bytes over the message: detect the type again.
    const mime = detectImportFile(bytes, job.storageKey)?.mime ?? message.mime;
    const products = await deps.extractImage(deps.env, bytes, mime, {
      categories,
    });
    return {
      candidates: products.flatMap((product, index) =>
        imageCandidates(product, index),
      ),
      columnMapping: null,
    };
  }

  const sheet = await deps.extractSheet(deps.env, bytes);
  const candidates: Candidate[] = sheet.rows.map((row) => {
    const { variant, ...data } = row.data;
    return {
      data,
      sourceRow: row.rowNumber,
      issues: row.issues,
      variantCell: variant,
    };
  });
  return {
    candidates: await categorizeSheet(candidates, categories, deps),
    columnMapping: { headers: sheet.headers, fields: sheet.mapping },
  };
}

/**
 * The import queue's consumer: extracts a job's products, validates and
 * matches them, and saves them for review. A retryable failure puts the job
 * back in the queue, up to three attempts; any other failure, or the last
 * attempt, marks it failed.
 */
export function createImportJobHandler(
  options: ImportProcessorDeps,
): ImportJobHandler {
  const deps = {
    env: options.env,
    // Resolved per job: images live in R2, spreadsheets in FILE_STORAGE.
    storageFor: (kind: ImportJobKind) =>
      options.storage ?? importStorageFor(kind),
    extractImage: options.extractImage ?? extractProductsFromImage,
    extractSheet: options.extractSheet ?? extractProductsFromSheet,
    // Without a key there is no model to ask; the rows keep no category.
    categorize:
      options.categorize ??
      (options.env.ANTHROPIC_API_KEY ? categorizeProducts : undefined),
  };
  const retryDelay = options.retryDelay ?? retryDelayMs;

  return async (
    message: ImportJobMessage,
    { attempt }: ImportJobContext,
  ): Promise<ImportJobResult> => {
    const job = await claimJob(message.jobId);
    if (!job) {
      return undefined;
    }

    try {
      const bytes = await deps.storageFor(job.kind).get(job.storageKey);
      // The store's categories guide the image model and name matching.
      const categories = (await listStoreCategories(job.storeId)).map(
        (category) => category.name,
      );
      const { candidates, columnMapping } = await extract(
        job,
        message,
        bytes,
        categories,
        deps,
      );
      const items = buildItems(
        job.id,
        candidates,
        await listMatchableProducts(job.storeId),
        categories,
        (await findActiveStore(job.storeId))?.currency,
      );
      await saveExtraction(job.id, items, columnMapping);
      return undefined;
    } catch (error) {
      const code =
        error instanceof AiExtractionError || error instanceof SheetImportError
          ? error.code
          : error instanceof Error
            ? error.name
            : "unknown";

      if (isRetryable(error) && attempt < maxImportAttempts) {
        console.warn(
          `Import job ${job.id} attempt ${attempt} failed (${code}); retrying.`,
        );
        await releaseJob(job.id);
        return { retryAfterMs: retryDelay(attempt) };
      }

      console.error(
        `Import job ${job.id} failed on attempt ${attempt} (${code}).`,
      );
      await failJob(job.id, failureMessage(error));
      return undefined;
    }
  };
}

/**
 * Sends jobs a restart left queued or processing back to the queue. Call
 * once at startup, after registering the handler.
 */
export async function requeueUnfinishedImports(
  queue: ImportQueue,
): Promise<number> {
  const jobs = await resetUnfinishedJobs();
  for (const job of jobs) {
    await queue.enqueue({
      jobId: job.id,
      userId: job.userId,
      kind: job.kind,
      storageKey: job.storageKey,
      mime: mimeForStoredFile(job.storageKey),
    });
  }
  return jobs.length;
}

/**
 * How long a job may sit queued before the periodic requeue sends it
 * again. Longer than the longest retry delay (144 s), so a job waiting for
 * its retry is left alone.
 */
export const staleQueuedMs = 10 * 60 * 1000;

/**
 * Sends forgotten jobs back to the queue: queued ones no message is
 * carrying (a send that failed, a message that expired) and processing
 * ones whose consumer died. For a Cloudflare cron trigger; the Node server
 * uses `requeueUnfinishedImports` at startup instead.
 */
export async function requeueStaleImports(
  queue: ImportQueue,
  queuedForMs = staleQueuedMs,
): Promise<number> {
  const jobs = await findStaleJobs(queuedForMs);
  for (const job of jobs) {
    await queue.enqueue({
      jobId: job.id,
      userId: job.userId,
      kind: job.kind,
      storageKey: job.storageKey,
      mime: mimeForStoredFile(job.storageKey),
    });
  }
  return jobs.length;
}
