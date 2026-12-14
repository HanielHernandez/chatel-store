import { apiRequest } from "@/lib/api";

export type StoreImageKind = "logo" | "cover" | "product" | "avatar" | "banner";

/**
 * Uploads an image. A store image names its store, whose plan storage
 * it counts against.
 */
export function uploadStoreImage(
  kind: StoreImageKind,
  file: File,
  storeId?: string,
) {
  const body = new FormData();
  body.set("kind", kind);
  body.set("file", file);
  if (storeId) {
    body.set("storeId", storeId);
  }

  return apiRequest<{ id: string; url: string }>("/api/uploads", {
    method: "POST",
    body,
  });
}
