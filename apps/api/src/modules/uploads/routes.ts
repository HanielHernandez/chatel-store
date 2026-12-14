import { Hono } from "hono";
import { authenticate } from "../../auth/session.js";
import { ApiError } from "../../http/errors.js";
import { ok } from "../../http/respond.js";
import { type ImageKind, imageKinds } from "./images.js";
import { uploadStoreImage } from "./service.js";

export const uploadRoutes = new Hono();

function imageKind(value: unknown): ImageKind {
  if (typeof value === "string" && imageKinds.includes(value as ImageKind)) {
    return value as ImageKind;
  }

  throw new ApiError(
    400,
    "VALIDATION_ERROR",
    "Elegí logo, portada, producto, avatar o banner.",
  );
}

uploadRoutes.post("/", authenticate, async (c) => {
  const body = await c.req.parseBody();
  const file = body.file;

  if (!(file instanceof File)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Elegí una imagen.");
  }

  const storeId =
    typeof body.storeId === "string" && body.storeId.trim() !== ""
      ? body.storeId.trim()
      : undefined;

  return ok(
    c,
    await uploadStoreImage(c.get("actor"), imageKind(body.kind), file, storeId),
    201,
  );
});
