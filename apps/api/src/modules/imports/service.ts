import { randomUUID } from "node:crypto";
import type { AuthUser } from "../../auth/session.js";
import { ApiError } from "../../http/errors.js";
import type { Page } from "../../http/list-query.js";
import {
  importImageStorage,
  importStorageFor,
} from "../../services/file-storage/private.js";
import { checkImportLimit } from "../plans/service.js";
import {
  categoryKey,
  listStoreCategories,
} from "../product-categories/repository.js";
import { canManageStore } from "../stores/access.js";
import { findActiveStore } from "../stores/repository.js";
import {
  declaredImageType,
  detectImportFile,
  displayFilename,
  isHeifLike,
  maxImportBytes,
  maxImportImageBytes,
  mimeForStoredFile,
  storageFilename,
} from "./file-type.js";
import { importQueue } from "./queue.js";
import {
  countJobsSince,
  deleteJob,
  findJob,
  findMatchedProducts,
  type ImportItemRow,
  type ImportJobRow,
  insertJobWithinLimit,
  listItems,
  listJobsByUser,
  type MatchedProductSummary,
  moveJob,
  oldestJobSince,
} from "./repository.js";
import {
  confirmImport,
  editImportItem,
  groupItems,
  ungroupItems,
} from "./review.js";
import type {
  CreateImageUploadInput,
  EditImportItemInput,
  GroupImportItemsInput,
  ImageUploadResponse,
  ImportItemResponse,
  ImportJobDetailResponse,
  ImportJobResponse,
  ListImportsQuery,
  UngroupImportItemsInput,
} from "./schemas.js";

export const dailyImportLimit = 20;
const limitWindowMs = 24 * 60 * 60 * 1000;

function toJobResponse(row: ImportJobRow): ImportJobResponse {
  return {
    id: row.id,
    storeId: row.storeId,
    kind: row.kind,
    originalFilename: row.originalFilename,
    status: row.status,
    totalItems: row.totalItems,
    error: row.error,
    columnMapping: row.columnMapping,
    confirmResult: row.confirmResult,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** The keys of a store's category names, to tell existing ones from new. */
async function storeCategoryKeys(storeId: string): Promise<Set<string>> {
  const rows = await listStoreCategories(storeId);
  return new Set(rows.map((row) => categoryKey(row.name)));
}

function itemCategory(data: Record<string, unknown>): string | null {
  const { category } = data;
  return typeof category === "string" && category.trim() !== ""
    ? category.trim()
    : null;
}

function toItemResponse(
  row: ImportItemRow,
  matched: Map<string, MatchedProductSummary>,
  categoryKeys: Set<string>,
): ImportItemResponse {
  const matchedProduct = row.matchedProductId
    ? (matched.get(row.matchedProductId) ?? null)
    : null;
  const category = itemCategory(row.data);
  // Confirming an update replaces the product's category with the item's.
  const categoryChange =
    row.action === "update" &&
    category !== null &&
    matchedProduct?.category &&
    categoryKey(matchedProduct.category) !== categoryKey(category)
      ? { from: matchedProduct.category, to: category }
      : null;
  return {
    id: row.id,
    data: row.data,
    valid: row.valid,
    errors: row.errors,
    action: row.action,
    matchedProductId: row.matchedProductId,
    matchedProduct,
    categoryStatus:
      category === null
        ? null
        : categoryKeys.has(categoryKey(category))
          ? "existing"
          : "new",
    categoryChange,
    position: row.position,
    sourceRow: row.sourceRow,
    groupId: row.groupId,
    variantName: row.variantName,
    createdAt: row.createdAt.toISOString(),
  };
}

async function rateLimited(userId: string, since: Date): Promise<ApiError> {
  const oldest = await oldestJobSince(userId, since);
  const retryAfterSeconds = oldest
    ? Math.max(
        1,
        Math.ceil((oldest.getTime() + limitWindowMs - Date.now()) / 1000),
      )
    : 60;
  return new ApiError(
    429,
    "RATE_LIMITED",
    `Podés hacer hasta ${dailyImportLimit} importaciones por día.`,
    { limit: dailyImportLimit, retryAfterSeconds },
    { "Retry-After": String(retryAfterSeconds) },
  );
}

/** Checks that the actor may import into the store and has imports left today. */
async function authorizeUpload(actor: AuthUser, storeId: string) {
  const store = await findActiveStore(storeId);
  if (!store) {
    throw new ApiError(404, "NOT_FOUND", "Store was not found.");
  }
  if (!canManageStore(actor, store.ownerUserId)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "You cannot import products into this store.",
    );
  }

  await checkImportLimit(store.id, store.ownerUserId);

  const since = new Date(Date.now() - limitWindowMs);
  if ((await countJobsSince(actor.id, since)) >= dailyImportLimit) {
    throw await rateLimited(actor.id, since);
  }
  return { store, since };
}

/**
 * Stores an uploaded spreadsheet and creates its import job, ready to
 * process. Images are uploaded straight to storage instead
 * (`createImageUpload`). Nothing is processed until `processImport`.
 */
export async function createImport(
  actor: AuthUser,
  input: { storeId: string; file: File },
): Promise<{ jobId: string }> {
  const { store, since } = await authorizeUpload(actor, input.storeId);

  if (input.file.size <= 0) {
    throw new ApiError(400, "EMPTY_FILE", "El archivo está vacío.");
  }
  if (input.file.size > maxImportBytes) {
    throw new ApiError(
      413,
      "FILE_TOO_LARGE",
      "El archivo puede pesar hasta 10 MB.",
    );
  }

  const bytes = new Uint8Array(await input.file.arrayBuffer());
  const detected = detectImportFile(bytes, input.file.name);
  if (!detected) {
    throw new ApiError(
      400,
      "UNSUPPORTED_FILE",
      "El archivo debe ser una hoja de cálculo XLSX, XLS o CSV.",
    );
  }
  if (detected.kind === "image") {
    throw new ApiError(
      400,
      "IMAGE_UPLOAD_REQUIRED",
      "Images are uploaded with POST /api/imports/image-uploads.",
    );
  }

  const jobId = randomUUID();
  const storageKey = `imports/${actor.id}/${jobId}/${storageFilename(
    input.file.name,
    detected.extension,
  )}`;
  const storage = importStorageFor("sheet");
  await storage.put({
    key: storageKey,
    body: bytes,
    contentType: detected.mime,
  });

  let job: ImportJobRow | null;
  try {
    job = await insertJobWithinLimit(
      {
        id: jobId,
        userId: actor.id,
        storeId: store.id,
        kind: "sheet",
        storageKey,
        originalFilename: displayFilename(input.file.name, detected.extension),
        status: "uploaded",
      },
      dailyImportLimit,
      since,
    );
  } catch (error) {
    await storage.delete(storageKey).catch(() => undefined);
    throw error;
  }

  if (!job) {
    await storage.delete(storageKey).catch(() => undefined);
    throw await rateLimited(actor.id, since);
  }
  return { jobId };
}

const uploadUrlSeconds = 10 * 60;

/**
 * Starts an image import: creates the job, waiting for its file, and a
 * short-lived URL the browser uploads the image to directly. The image is
 * checked in `completeImageUpload`.
 */
export async function createImageUpload(
  actor: AuthUser,
  input: CreateImageUploadInput,
): Promise<ImageUploadResponse> {
  const { store, since } = await authorizeUpload(actor, input.storeId);

  const declared = declaredImageType(input.filename, input.contentType);
  if (!declared) {
    throw new ApiError(
      400,
      "UNSUPPORTED_FILE",
      "La imagen debe ser JPG, PNG, WebP o GIF.",
    );
  }
  if (input.size > maxImportImageBytes) {
    throw new ApiError(
      413,
      "FILE_TOO_LARGE",
      "Cada imagen puede pesar hasta 7 MB.",
    );
  }

  // Fails with STORAGE_NOT_CONFIGURED before any job is created.
  const storage = importImageStorage();

  const jobId = randomUUID();
  const storageKey = `imports/${actor.id}/${jobId}/${storageFilename(
    input.filename,
    declared.extension,
  )}`;
  const job = await insertJobWithinLimit(
    {
      id: jobId,
      userId: actor.id,
      storeId: store.id,
      kind: "image",
      storageKey,
      originalFilename: displayFilename(input.filename, declared.extension),
      status: "uploading",
    },
    dailyImportLimit,
    since,
  );
  if (!job) {
    throw await rateLimited(actor.id, since);
  }

  const uploadUrl = await storage.createUploadUrl({
    key: storageKey,
    contentType: declared.mime,
    expiresInSeconds: uploadUrlSeconds,
  });
  return {
    jobId,
    uploadUrl,
    method: "PUT",
    headers: { "content-type": declared.mime },
    expiresAt: new Date(Date.now() + uploadUrlSeconds * 1000).toISOString(),
  };
}

async function ownJob(actor: AuthUser, jobId: string): Promise<ImportJobRow> {
  const job = await findJob(jobId);
  // Someone else's job answers like a missing one, so ids leak nothing.
  if (!job || job.userId !== actor.id) {
    throw new ApiError(404, "NOT_FOUND", "Import was not found.");
  }
  return job;
}

/**
 * Called by the browser after uploading an image: checks what actually
 * arrived (size, and the real type from its bytes) and marks the job ready
 * to process. A file that fails is deleted with its job. Calling it again
 * after success returns the job unchanged.
 */
export async function completeImageUpload(
  actor: AuthUser,
  jobId: string,
): Promise<ImportJobResponse> {
  const job = await ownJob(actor, jobId);
  if (job.kind !== "image" || job.status !== "uploading") {
    if (job.kind === "image" && job.status !== "uploading") {
      return toJobResponse(job);
    }
    throw new ApiError(409, "NOT_UPLOADING", "This import is not uploading.");
  }

  const storage = importImageStorage();
  const size = await storage.size(job.storageKey);
  if (size === null) {
    throw new ApiError(
      409,
      "UPLOAD_MISSING",
      "Todavía no recibimos la imagen. Subila de nuevo.",
    );
  }

  async function reject(error: ApiError): Promise<never> {
    await storage.delete(job.storageKey).catch(() => undefined);
    await deleteJob(job.id);
    throw error;
  }

  if (size <= 0 || size > maxImportImageBytes) {
    return reject(
      new ApiError(
        413,
        "FILE_TOO_LARGE",
        "Cada imagen puede pesar hasta 7 MB.",
      ),
    );
  }
  const bytes = await storage.get(job.storageKey);
  const detected = detectImportFile(bytes, job.storageKey);
  if (detected?.kind !== "image") {
    return reject(
      new ApiError(
        400,
        "UNSUPPORTED_FILE",
        isHeifLike(bytes)
          ? "La foto está en formato HEIC o AVIF. Guardala como JPG o PNG y subila de nuevo."
          : "El archivo no es una imagen JPG, PNG, WebP o GIF válida.",
      ),
    );
  }

  const uploaded = await moveJob(job.id, ["uploading"], "uploaded");
  return toJobResponse(uploaded ?? (await ownJob(actor, jobId)));
}

/**
 * Sends an uploaded job, or a failed one, to the queue. Repeating the call
 * while it is queued or processing changes nothing.
 */
export async function processImport(
  actor: AuthUser,
  jobId: string,
): Promise<ImportJobResponse> {
  const job = await ownJob(actor, jobId);
  if (job.status === "queued" || job.status === "processing") {
    return toJobResponse(job);
  }

  const queued = await moveJob(job.id, ["uploaded", "failed"], "queued");
  if (!queued) {
    throw new ApiError(
      409,
      "IMPORT_NOT_PROCESSABLE",
      job.status === "uploading"
        ? "Esperá a que termine de subirse el archivo."
        : "Esta importación ya fue procesada.",
      { status: job.status },
    );
  }

  try {
    await importQueue.enqueue({
      jobId: queued.id,
      userId: queued.userId,
      kind: queued.kind,
      storageKey: queued.storageKey,
      mime: mimeForStoredFile(queued.storageKey),
    });
  } catch (error) {
    // The job stays queued; the startup requeue picks it up.
    console.error(
      `Could not enqueue import job ${queued.id}:`,
      error instanceof Error ? error.message : "unknown error",
    );
  }
  return toJobResponse(queued);
}

/** One of the actor's own import jobs with its items. */
export async function getImport(
  actor: AuthUser,
  id: string,
): Promise<ImportJobDetailResponse> {
  const job = await findJob(id);
  // Someone else's job answers like a missing one, so ids leak nothing.
  if (!job || job.userId !== actor.id) {
    throw new ApiError(404, "NOT_FOUND", "Import was not found.");
  }
  const items = await listItems(job.id);
  const matched = await findMatchedProducts(
    job.storeId,
    items.flatMap((item) =>
      item.matchedProductId ? [item.matchedProductId] : [],
    ),
  );
  const categoryKeys = await storeCategoryKeys(job.storeId);
  return {
    ...toJobResponse(job),
    items: items.map((item) => toItemResponse(item, matched, categoryKeys)),
  };
}

/** The actor's import jobs, newest first. */
export async function listImports(
  actor: AuthUser,
  query: ListImportsQuery,
): Promise<Page<ImportJobResponse>> {
  const { items, total } = await listJobsByUser(
    actor.id,
    query.page,
    query.pageSize,
  );
  return {
    items: items.map(toJobResponse),
    page: query.page,
    pageSize: query.pageSize,
    total,
  };
}

/** Edits one item of the actor's import in review. */
export async function updateImportItem(
  actor: AuthUser,
  jobId: string,
  itemId: string,
  input: EditImportItemInput,
): Promise<ImportItemResponse> {
  const item = await editImportItem(actor, jobId, itemId, input);
  const job = await findJob(jobId);
  const matched =
    job && item.matchedProductId
      ? await findMatchedProducts(job.storeId, [item.matchedProductId])
      : new Map();
  const categoryKeys = job
    ? await storeCategoryKeys(job.storeId)
    : new Set<string>();
  return toItemResponse(item, matched, categoryKeys);
}

/** Groups items of the actor's import as variants of one product; returns the job. */
export async function groupImportItems(
  actor: AuthUser,
  jobId: string,
  input: GroupImportItemsInput,
): Promise<ImportJobDetailResponse> {
  await groupItems(actor, jobId, input);
  return getImport(actor, jobId);
}

/** Takes items of the actor's import out of their groups; returns the job. */
export async function ungroupImportItems(
  actor: AuthUser,
  jobId: string,
  input: UngroupImportItemsInput,
): Promise<ImportJobDetailResponse> {
  await ungroupItems(actor, jobId, input);
  return getImport(actor, jobId);
}

export { confirmImport };
