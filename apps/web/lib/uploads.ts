import { apiRequest } from "@/lib/api";

export type StoreImageKind = "logo" | "cover" | "product" | "avatar";

export function uploadStoreImage(kind: StoreImageKind, file: File) {
  const body = new FormData();
  body.set("kind", kind);
  body.set("file", file);

  return apiRequest<{ url: string }>("/api/uploads", {
    method: "POST",
    body,
  });
}
