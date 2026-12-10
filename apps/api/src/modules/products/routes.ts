import { Hono } from "hono";
import { authenticate } from "../../auth/session.js";
import { idParamSchema } from "../../http/list-query.js";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import { updateProductSchema } from "./schemas.js";
import { deleteProduct, getProduct, updateProduct } from "./service.js";

/**
 * One product, for its store's owner or an admin. Listing and creating are
 * under the store: `GET` and `POST /api/stores/:id/products`.
 */
export const productRoutes = new Hono();

productRoutes.get(
  "/:id",
  authenticate,
  validate("param", idParamSchema),
  async (c) => {
    return ok(c, await getProduct(c.get("actor"), c.req.valid("param").id));
  },
);

productRoutes.patch(
  "/:id",
  authenticate,
  validate("param", idParamSchema),
  validate("json", updateProductSchema),
  async (c) => {
    return ok(
      c,
      await updateProduct(
        c.get("actor"),
        c.req.valid("param").id,
        c.req.valid("json"),
      ),
    );
  },
);

productRoutes.delete(
  "/:id",
  authenticate,
  validate("param", idParamSchema),
  async (c) => {
    return ok(c, await deleteProduct(c.get("actor"), c.req.valid("param").id));
  },
);
