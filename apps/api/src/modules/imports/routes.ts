import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { authenticate } from "../../auth/session.js";
import { ApiError } from "../../http/errors.js";
import { idParamSchema } from "../../http/list-query.js";
import { errorBody, ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import { maxImportBytes } from "./file-type.js";
import {
  confirmImportSchema,
  createImageUploadSchema,
  createImportFieldsSchema,
  editImportItemSchema,
  groupImportItemsSchema,
  importItemParamsSchema,
  listImportsQuerySchema,
  ungroupImportItemsSchema,
} from "./schemas.js";
import {
  completeImageUpload,
  confirmImport,
  createImageUpload,
  createImport,
  getImport,
  groupImportItems,
  listImports,
  processImport,
  ungroupImportItems,
  updateImportItem,
} from "./service.js";

export const importRoutes = new Hono();

// Room for the multipart boundaries and the other form fields.
const multipartOverhead = 64 * 1024;

importRoutes.post(
  "/",
  authenticate,
  bodyLimit({
    maxSize: maxImportBytes + multipartOverhead,
    onError: (c) =>
      c.json(
        errorBody("FILE_TOO_LARGE", "El archivo puede pesar hasta 10 MB."),
        413,
      ),
  }),
  async (c) => {
    const body = await c.req.parseBody();
    const file = body.file;

    if (!(file instanceof File)) {
      throw new ApiError(400, "VALIDATION_ERROR", "Elegí un archivo.");
    }

    const fields = createImportFieldsSchema.safeParse({
      storeId: body.storeId,
    });
    if (!fields.success) {
      throw new ApiError(400, "VALIDATION_ERROR", "Elegí una tienda.");
    }

    return ok(
      c,
      await createImport(c.get("actor"), {
        storeId: fields.data.storeId,
        file,
      }),
      202,
    );
  },
);

importRoutes.get(
  "/",
  authenticate,
  validate("query", listImportsQuerySchema),
  async (c) => {
    return ok(c, await listImports(c.get("actor"), c.req.valid("query")));
  },
);

importRoutes.get(
  "/:id",
  authenticate,
  validate("param", idParamSchema),
  async (c) => {
    return ok(c, await getImport(c.get("actor"), c.req.valid("param").id));
  },
);

importRoutes.patch(
  "/:id/items/:itemId",
  authenticate,
  validate("param", importItemParamsSchema),
  validate("json", editImportItemSchema),
  async (c) => {
    const { id, itemId } = c.req.valid("param");
    return ok(
      c,
      await updateImportItem(c.get("actor"), id, itemId, c.req.valid("json")),
    );
  },
);

/** Groups items as variants of one product. Returns the whole job. */
importRoutes.post(
  "/:id/groups",
  authenticate,
  validate("param", idParamSchema),
  validate("json", groupImportItemsSchema),
  async (c) => {
    return ok(
      c,
      await groupImportItems(
        c.get("actor"),
        c.req.valid("param").id,
        c.req.valid("json"),
      ),
    );
  },
);

/** Takes items out of their groups. Returns the whole job. */
importRoutes.post(
  "/:id/ungroup",
  authenticate,
  validate("param", idParamSchema),
  validate("json", ungroupImportItemsSchema),
  async (c) => {
    return ok(
      c,
      await ungroupImportItems(
        c.get("actor"),
        c.req.valid("param").id,
        c.req.valid("json"),
      ),
    );
  },
);

importRoutes.post(
  "/:id/confirm",
  authenticate,
  validate("param", idParamSchema),
  validate("json", confirmImportSchema),
  async (c) => {
    return ok(
      c,
      await confirmImport(
        c.get("actor"),
        c.req.valid("param").id,
        c.req.valid("json"),
      ),
    );
  },
);

/** Starts an image import: returns a signed URL to PUT the image to. */
importRoutes.post(
  "/image-uploads",
  authenticate,
  validate("json", createImageUploadSchema),
  async (c) => {
    return ok(
      c,
      await createImageUpload(c.get("actor"), c.req.valid("json")),
      201,
    );
  },
);

/** Called after the browser uploaded the image: checks it, marks it uploaded. */
importRoutes.post(
  "/:id/upload-complete",
  authenticate,
  validate("param", idParamSchema),
  async (c) => {
    return ok(
      c,
      await completeImageUpload(c.get("actor"), c.req.valid("param").id),
    );
  },
);

/** Queues an uploaded (or failed) import for extraction. */
importRoutes.post(
  "/:id/process",
  authenticate,
  validate("param", idParamSchema),
  async (c) => {
    return ok(
      c,
      await processImport(c.get("actor"), c.req.valid("param").id),
      202,
    );
  },
);
