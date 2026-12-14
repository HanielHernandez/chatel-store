import { apiRequest } from "@/lib/api";
import type { PageResult } from "@/lib/catalog";

export type StoreFileKind = "product" | "logo" | "cover";

export type FileUse =
  | { type: "product"; id: string; name: string }
  | { type: "logo" }
  | { type: "cover" };

export type StoreFileRecord = {
  id: string;
  url: string;
  /** The uploaded file's name, or the stored one for older images. */
  name: string;
  kind: StoreFileKind;
  contentType: string;
  /** Null for an old image whose size could not be read. */
  bytes: number | null;
  createdAt: string;
  /** Empty when the image is shown nowhere. */
  usedBy: FileUse[];
};

export type StoreFilesPage = PageResult<StoreFileRecord> & {
  /** Bytes counted against the plan: images in use and recent uploads. */
  storageBytes: number;
  /** The plan's storage, or null when unlimited. */
  limitBytes: number | null;
};

export type StoreFilesQuery = {
  page: number;
  pageSize: number;
  kind?: StoreFileKind;
  used?: boolean;
};

/** A store's images, with where each is shown. For its owner or an admin. */
export function listStoreFiles(storeId: string, query: StoreFilesQuery) {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  });
  if (query.kind) {
    params.set("kind", query.kind);
  }
  if (query.used !== undefined) {
    params.set("used", String(query.used));
  }
  return apiRequest<StoreFilesPage>(
    `/api/stores/${encodeURIComponent(storeId)}/files?${params}`,
  );
}
