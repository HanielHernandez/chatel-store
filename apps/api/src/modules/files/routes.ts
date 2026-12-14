import { Hono } from "hono";
import { authenticate } from "../../auth/session.js";
import { idParamSchema } from "../../http/list-query.js";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import { listStoreFilesQuerySchema } from "./schemas.js";
import { getStoreFiles } from "./service.js";

/** Mounted under /api/stores. */
export const storeFileRoutes = new Hono();

// A store's images, with their sizes and where each is shown.
storeFileRoutes.get(
  "/:id/files",
  authenticate,
  validate("param", idParamSchema),
  validate("query", listStoreFilesQuerySchema),
  async (c) => {
    return ok(
      c,
      await getStoreFiles(
        c.get("actor"),
        c.req.valid("param").id,
        c.req.valid("query"),
      ),
    );
  },
);
