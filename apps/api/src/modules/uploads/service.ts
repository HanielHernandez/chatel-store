import { randomUUID } from "node:crypto";
import type { AuthUser } from "../../auth/session.js";
import { ApiError } from "../../http/errors.js";
import { putPublicImage } from "../../services/file-storage/s3.js";
import { canCreateStore } from "../stores/access.js";
import {
  type ImageKind,
  imageObjectKey,
  inspectImage,
  maxImageBytes,
} from "./images.js";

export async function uploadStoreImage(
  actor: AuthUser,
  kind: ImageKind,
  file: File,
): Promise<{ url: string }> {
  // Any signed-in user can set a profile picture; store images need a store role.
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

  const stored = await putPublicImage({
    key: imageObjectKey(kind, image.extension, randomUUID()),
    body: bytes,
    contentType: image.contentType,
  });

  return stored;
}
