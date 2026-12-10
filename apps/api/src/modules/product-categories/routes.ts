import { Hono } from "hono";
import { authenticate } from "../../auth/session.js";
import { idParamSchema } from "../../http/list-query.js";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import { updateProductCategorySchema } from "./schemas.js";
import { deleteProductCategory, updateProductCategory } from "./service.js";

/**
 * One product category, for its store's owner or an admin. Listing and
 * creating are under the store: `GET` and
 * `POST /api/stores/:id/product-categories`.
 */
export const productCategoryRoutes = new Hono();

productCategoryRoutes.patch(
  "/:id",
  authenticate,
  validate("param", idParamSchema),
  validate("json", updateProductCategorySchema),
  async (c) => {
    return ok(
      c,
      await updateProductCategory(
        c.get("actor"),
        c.req.valid("param").id,
        c.req.valid("json"),
      ),
    );
  },
);

productCategoryRoutes.delete(
  "/:id",
  authenticate,
  validate("param", idParamSchema),
  async (c) => {
    return ok(
      c,
      await deleteProductCategory(c.get("actor"), c.req.valid("param").id),
    );
  },
);
