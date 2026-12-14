import { ApiRequestError, apiRequest } from "@/lib/api";
import type { PageResult } from "@/lib/catalog";

export type ImportJobKind = "image" | "sheet";
export type ImportJobStatus =
  | "uploading"
  | "uploaded"
  | "queued"
  | "processing"
  | "review"
  | "completed"
  | "failed";
export type ImportItemAction = "create" | "update" | "skip";
export type ImportCurrency = "NIO" | "USD";

/** The product fields an import item can hold, as extracted or edited. */
export type ImportItemData = {
  name?: string | null;
  description?: string | null;
  price?: number | null;
  currency?: string | null;
  sku?: string | null;
  stock?: number | null;
  /** The store category the product belongs to, by name. */
  category?: string | null;
};

export type ImportItemField = keyof ImportItemData;

export type ImportItemError = {
  path: string;
  message: string;
  code?: string;
};

export type ImportConfirmResult = {
  created: number;
  updated: number;
  skipped: number;
  invalid: number;
  /** Categories the confirm created; missing on older imports. */
  categoriesCreated?: number;
  /** Variants written from grouped items; missing when none. */
  variants?: number;
};

export type ImportColumnMapping = {
  headers: string[];
  /** `variant`: a column of sizes or flavors, used to group rows. */
  fields: Partial<Record<ImportItemField | "variant", string | null>>;
};

export type ImportJob = {
  id: string;
  storeId: string;
  kind: ImportJobKind;
  originalFilename: string;
  status: ImportJobStatus;
  totalItems: number;
  error: string | null;
  columnMapping: ImportColumnMapping | null;
  confirmResult: ImportConfirmResult | null;
  createdAt: string;
  updatedAt: string;
};

export type ImportItem = {
  id: string;
  data: ImportItemData;
  valid: boolean;
  errors: ImportItemError[] | null;
  action: ImportItemAction;
  matchedProductId: string | null;
  matchedProduct: {
    id: string;
    name: string;
    sku: string | null;
    /** Its current category's name, or null. */
    category: string | null;
  } | null;
  /** Whether the store has the item's category, or confirming creates it. */
  categoryStatus: "existing" | "new" | null;
  /** For an update that replaces the product's category with another. */
  categoryChange: { from: string; to: string } | null;
  position: number;
  sourceRow: number | null;
  /** Items with the same group become one product with a variant each. */
  groupId: string | null;
  /** The item's variant name ("500 g") while it is in a group. */
  variantName: string | null;
  createdAt: string;
};

/** Fields the items of a group share: those of the product. */
export const productLevelFields: ImportItemField[] = [
  "name",
  "description",
  "currency",
  "sku",
  "category",
];

export type ImportJobDetail = ImportJob & { items: ImportItem[] };

/** Upload limits the API enforces; checked here first to answer sooner. */
export const maxImportBytes = 10 * 1024 * 1024;
/** Claude reads images up to about 7.5 MB; larger ones fail after upload. */
export const maxImportImageBytes = 7 * 1024 * 1024;
export const imageExtensions = ["jpg", "jpeg", "png", "webp", "gif"];
export const sheetExtensions = ["xlsx", "xls", "csv"];

export function fileKind(file: File): ImportJobKind | null {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (imageExtensions.includes(extension)) {
    return "image";
  }
  if (sheetExtensions.includes(extension)) {
    return "sheet";
  }
  return null;
}

/** Waiting for the queue or the extractor: poll until this is false. */
export function isPending(status: ImportJobStatus): boolean {
  return status === "queued" || status === "processing";
}

type ImageUpload = {
  jobId: string;
  uploadUrl: string;
  method: "PUT";
  headers: Record<string, string>;
};

/**
 * Uploads one catalog file without processing it. A spreadsheet goes to the
 * API; an image goes straight to private storage with a signed URL, and the
 * API then checks what arrived. Process it later with `processImport`.
 */
export async function uploadImport(
  storeId: string,
  file: File,
): Promise<{ jobId: string }> {
  if (fileKind(file) === "image") {
    return uploadImage(storeId, file);
  }
  return uploadSheet(storeId, file);
}

async function uploadImage(storeId: string, file: File) {
  const upload = await apiRequest<ImageUpload>("/api/imports/image-uploads", {
    method: "POST",
    body: JSON.stringify({
      storeId,
      filename: file.name,
      contentType: file.type,
      size: file.size,
    }),
  });

  let stored: Response;
  try {
    stored = await fetch(upload.uploadUrl, {
      method: upload.method,
      headers: upload.headers,
      body: file,
    });
  } catch {
    throw new Error(
      "No se pudo subir la imagen. Revisá tu conexión e intentá de nuevo.",
    );
  }
  if (!stored.ok) {
    throw new Error("No se pudo subir la imagen. Intentá de nuevo.");
  }

  await apiRequest(
    `/api/imports/${encodeURIComponent(upload.jobId)}/upload-complete`,
    { method: "POST" },
  );
  return { jobId: upload.jobId };
}

/** Sends an uploaded (or failed) import to be read. */
export function processImport(jobId: string) {
  return apiRequest<ImportJob>(
    `/api/imports/${encodeURIComponent(jobId)}/process`,
    { method: "POST" },
  );
}

function uploadSheet(storeId: string, file: File) {
  const body = new FormData();
  body.set("storeId", storeId);
  body.set("file", file);
  return apiRequest<{ jobId: string }>("/api/imports", {
    method: "POST",
    body,
  });
}

export function getImport(id: string) {
  return apiRequest<ImportJobDetail>(`/api/imports/${encodeURIComponent(id)}`);
}

export function listImports(pageSize = 10) {
  return apiRequest<PageResult<ImportJob>>(`/api/imports?pageSize=${pageSize}`);
}

export function updateImportItem(
  jobId: string,
  itemId: string,
  body: {
    data?: ImportItemData;
    action?: ImportItemAction;
    matchedProductId?: string | null;
    variantName?: string | null;
  },
) {
  return apiRequest<ImportItem>(
    `/api/imports/${encodeURIComponent(jobId)}/items/${encodeURIComponent(itemId)}`,
    { method: "PATCH", body: JSON.stringify(body) },
  );
}

/** Makes these items one product with a variant each. */
export function groupImportItems(jobId: string, itemIds: string[]) {
  return apiRequest<ImportJobDetail>(
    `/api/imports/${encodeURIComponent(jobId)}/groups`,
    { method: "POST", body: JSON.stringify({ itemIds }) },
  );
}

/** Takes these items out of their groups, each a product of its own again. */
export function ungroupImportItems(jobId: string, itemIds: string[]) {
  return apiRequest<ImportJobDetail>(
    `/api/imports/${encodeURIComponent(jobId)}/ungroup`,
    { method: "POST", body: JSON.stringify({ itemIds }) },
  );
}

export function confirmImport(jobId: string, itemIds?: string[]) {
  return apiRequest<ImportConfirmResult>(
    `/api/imports/${encodeURIComponent(jobId)}/confirm`,
    { method: "POST", body: JSON.stringify(itemIds ? { itemIds } : {}) },
  );
}

/** Codes whose API message is written in Spanish for the seller. */
const sellerFacingCodes = new Set([
  "FILE_TOO_LARGE",
  "EMPTY_FILE",
  "UNSUPPORTED_FILE",
  "RATE_LIMITED",
  "IMPORT_CONFLICTS",
  "IMPORT_NOT_IN_REVIEW",
  "MATCH_REQUIRED",
  "PRODUCT_NOT_FOUND",
  "IMPORT_NOT_PROCESSABLE",
  "UPLOAD_MISSING",
  "STORAGE_NOT_CONFIGURED",
  "CATEGORY_LIMIT",
  "PLAN_LIMIT_REACHED",
]);

export function importErrorMessage(caught: unknown, fallback: string): string {
  if (
    caught instanceof ApiRequestError &&
    caught.code &&
    sellerFacingCodes.has(caught.code) &&
    caught.serverMessage
  ) {
    return caught.serverMessage;
  }
  return caught instanceof Error ? caught.message : fallback;
}

/** The items a 409 IMPORT_CONFLICTS names, with what is wrong with each. */
export function conflictItems(
  caught: unknown,
): { itemId: string; message: string }[] {
  if (
    !(caught instanceof ApiRequestError) ||
    caught.code !== "IMPORT_CONFLICTS"
  ) {
    return [];
  }
  const items = (caught.details as { items?: unknown } | undefined)?.items;
  return Array.isArray(items)
    ? items.filter(
        (item): item is { itemId: string; message: string } =>
          typeof item?.itemId === "string" && typeof item?.message === "string",
      )
    : [];
}

export const fieldLabels: Record<ImportItemField, string> = {
  name: "nombre",
  description: "descripción",
  price: "precio",
  currency: "moneda",
  sku: "código",
  stock: "existencia",
  category: "categoría",
};

export const statusLabels: Record<ImportJobStatus, string> = {
  uploading: "Subiendo",
  uploaded: "Lista para procesar",
  queued: "En cola",
  processing: "Leyendo",
  review: "Para revisar",
  completed: "Confirmada",
  failed: "Falló",
};
