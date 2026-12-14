import { isAdminRole } from "../../auth/roles.js";
import type { AuthUser } from "../../auth/session.js";
import { env } from "../../config/env.js";
import type { FileKind } from "../../db/schema/files.js";
import { ApiError } from "../../http/errors.js";
import { planForOwner } from "../plans/service.js";
import { canManageStore } from "../stores/access.js";
import { findActiveStore } from "../stores/repository.js";
import {
  findFilesByUrl,
  listStoreFiles,
  storeFileBytes,
} from "./repository.js";
import type { ListStoreFilesQuery, StoreFilesResponse } from "./schemas.js";

/**
 * Whether an image may be saved on a store, a product or a profile: it must
 * be a file of our upload, of the right kind, and either of this store or
 * not given to any store yet and uploaded by the actor (or an admin is
 * saving it). URLs listed in `saved` are already on the record and pass.
 * Without public storage configured (tests, local without R2) nothing is
 * checked.
 */
export async function uploadedImagesAllowed(
  actor: AuthUser,
  input: {
    urls: (string | null | undefined)[];
    kind: FileKind;
    storeId: string | null;
    saved?: (string | null)[];
  },
): Promise<boolean> {
  if (!env.R2_PUBLIC_URL) {
    return true;
  }
  const saved = new Set(input.saved ?? []);
  const urls = [
    ...new Set(
      input.urls.filter(
        (url): url is string =>
          typeof url === "string" && url !== "" && !saved.has(url),
      ),
    ),
  ];
  if (urls.length === 0) {
    return true;
  }
  const found = new Map(
    (await findFilesByUrl(urls)).map((file) => [file.url, file]),
  );
  return urls.every((url) => {
    const file = found.get(url);
    if (!file || file.kind !== input.kind) {
      return false;
    }
    if (input.storeId !== null && file.storeId === input.storeId) {
      return true;
    }
    return (
      file.storeId === null &&
      (file.uploadedByUserId === actor.id || isAdminRole(actor.role))
    );
  });
}

/** A store's images, with where each is shown, for its owner or an admin. */
export async function getStoreFiles(
  actor: AuthUser,
  storeId: string,
  query: ListStoreFilesQuery,
): Promise<StoreFilesResponse> {
  const store = await findActiveStore(storeId);
  if (!store || !canManageStore(actor, store.ownerUserId)) {
    throw new ApiError(404, "NOT_FOUND", "Store was not found.");
  }
  const [{ rows, total }, storageBytes, { plan }] = await Promise.all([
    listStoreFiles(store.id, query),
    storeFileBytes(store.id),
    planForOwner(store.ownerUserId),
  ]);
  return {
    items: rows.map((row) => ({
      id: row.id,
      url: row.url,
      name: row.name ?? row.key.slice(row.key.lastIndexOf("/") + 1),
      kind: row.kind,
      contentType: row.contentType,
      bytes: row.bytes,
      createdAt: row.createdAt.toISOString(),
      usedBy: [
        ...(row.isLogo ? [{ type: "logo" as const }] : []),
        ...(row.isCover ? [{ type: "cover" as const }] : []),
        ...row.products.map((product) => ({
          type: "product" as const,
          id: product.id,
          name: product.name,
        })),
      ],
    })),
    page: query.page,
    pageSize: query.pageSize,
    total,
    storageBytes,
    limitBytes: plan.limits.maxStorageBytes,
  };
}
