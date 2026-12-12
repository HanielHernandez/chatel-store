import { randomUUID } from "node:crypto";
import type { Currency } from "../../db/schema/catalog.js";
import type {
  ImportColumnMapping,
  ImportJobKind,
} from "../../db/schema/imports.js";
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
  retryDelay?: (attempt: number) => number;
};

/** One product candidate before validation, from either extractor. */
type Candidate = {
  data: Record<string, unknown>;
  sourceRow: number | null;
  issues: FieldIssue[];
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

/**
 * Validates candidates and matches them to the store's products and
 * categories. Invalid items are kept, with their errors, for the owner to
 * fix.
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

  return candidates.map((original, position) => {
    const candidate = withStoreCategory(
      withDefaultCurrency(original, storeCurrency),
      storeCategories,
    );
    const checked = checkImportItem(candidate.data, storeCurrency);
    const errors = describeItemErrors(
      candidate.data,
      checked.errors,
      candidate.issues,
    );

    // Two items with one SKU would both create, or both update, the same
    // product: keep the first and flag the rest.
    const sku = skuKey(candidate.data);
    const first = sku === null ? undefined : firstWithSku.get(sku);
    if (sku !== null && first === undefined) {
      firstWithSku.set(sku, position);
    } else if (first !== undefined) {
      errors.push(repeatedSkuError(first));
    }

    const { action, matchedProductId } = match(candidate.data);
    return {
      id: randomUUID(),
      jobId,
      data: candidate.data,
      valid: checked.valid && first === undefined,
      errors: errors.length > 0 ? errors : null,
      action,
      matchedProductId,
      position,
      sourceRow: candidate.sourceRow,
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

async function extract(
  job: ImportJobRow,
  message: ImportJobMessage,
  bytes: Uint8Array,
  categories: string[],
  deps: Required<Omit<ImportProcessorDeps, "retryDelay" | "storage">>,
): Promise<Extraction> {
  if (job.kind === "image") {
    // Trust the bytes over the message: detect the type again.
    const mime = detectImportFile(bytes, job.storageKey)?.mime ?? message.mime;
    const products = await deps.extractImage(deps.env, bytes, mime, {
      categories,
    });
    return {
      candidates: products.map((product) => ({
        data: isRecord(product) ? product : {},
        sourceRow: null,
        issues: [],
      })),
      columnMapping: null,
    };
  }

  const sheet = await deps.extractSheet(deps.env, bytes);
  return {
    candidates: sheet.rows.map((row) => ({
      data: { ...row.data },
      sourceRow: row.rowNumber,
      issues: row.issues,
    })),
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
