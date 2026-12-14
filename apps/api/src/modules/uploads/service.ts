import { randomUUID } from "node:crypto";
import { isAdminRole, isBusinessOwnerRole } from "../../auth/roles.js";
import type { AuthUser } from "../../auth/session.js";
import { ApiError } from "../../http/errors.js";
import { putPublicImage } from "../../services/file-storage/s3.js";
import { insertFile } from "../files/repository.js";
import { listOwnerStoreIds } from "../plans/repository.js";
import { checkStorageLimit } from "../plans/service.js";
import { canCreateStore, canManageStore } from "../stores/access.js";
import { findActiveStore } from "../stores/repository.js";
import {
  displayName,
  type ImageKind,
  imageObjectKey,
  inspectImage,
  maxImageBytes,
} from "./images.js";

/**
 * The store an image belongs to and counts against: the one named, which
 * the actor must manage, or else, for a product photo, an owner's only
 * store. Null when there is none yet (a logo for a store not created yet,
 * or an admin who named no store): the store is set when the image is
 * saved on one. Avatars never have a store.
 */
async function imageStore(
  actor: AuthUser,
  kind: ImageKind,
  storeId: string | undefined,
): Promise<{ id: string; ownerUserId: string } | null> {
  if (kind === "avatar" || kind === "banner") {
    return null;
  }
  if (storeId) {
    const store = await findActiveStore(storeId);
    if (!store || !canManageStore(actor, store.ownerUserId)) {
      throw new ApiError(404, "NOT_FOUND", "Store was not found.");
    }
    return { id: store.id, ownerUserId: store.ownerUserId };
  }
  if (kind === "product" && isBusinessOwnerRole(actor.role)) {
    const [first] = await listOwnerStoreIds(actor.id);
    if (first) {
      return { id: first, ownerUserId: actor.id };
    }
  }
  return null;
}

export async function uploadStoreImage(
  actor: AuthUser,
  kind: ImageKind,
  file: File,
  storeId?: string,
): Promise<{ id: string; url: string }> {
  // Any signed-in user can set a profile picture; site banners are for
  // admins; store images need a store role.
  if (kind === "banner" && !isAdminRole(actor.role)) {
    throw new ApiError(403, "FORBIDDEN", "You cannot upload this image.");
  }
  if (kind !== "avatar" && !canCreateStore(actor)) {
    throw new ApiError(403, "FORBIDDEN", "You cannot upload this image.");
  }

  if (file.size <= 0 || file.size > maxImageBytes) {
    throw new ApiError(
      400,
      "FILE_TOO_LARGE",
      "La imagen puede pesar hasta 5 MB.",
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const image = inspectImage(bytes);

  if (!image) {
    throw new ApiError(
      400,
      "UNSUPPORTED_IMAGE",
      "La imagen debe ser JPG, PNG o WebP.",
    );
  }

  // A store's images count against its plan storage.
  const store = await imageStore(actor, kind, storeId);
  if (store) {
    await checkStorageLimit(store.id, store.ownerUserId, bytes.length);
  }

  const id = randomUUID();
  const key = imageObjectKey(kind, image.extension, id);
  const stored = await putPublicImage({
    key,
    body: bytes,
    contentType: image.contentType,
  });

  await insertFile({
    id,
    key,
    url: stored.url,
    name: displayName(file.name),
    kind,
    contentType: image.contentType,
    bytes: bytes.length,
    storeId: store?.id ?? null,
    uploadedByUserId: actor.id,
  });

  return { id, url: stored.url };
}
