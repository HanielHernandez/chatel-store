import { Hono } from "hono";
import { authenticate } from "../../auth/session.js";
import { idParamSchema } from "../../http/list-query.js";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import {
  listAllProductsQuerySchema,
  searchProductsQuerySchema,
  suggestProductsQuerySchema,
  updateProductSchema,
} from "./schemas.js";
import {
  deleteProduct,
  getProduct,
  getPublicProduct,
  listAllProducts,
  searchCatalog,
  suggestCatalog,
  updateProduct,
} from "./service.js";

/**
 * The public catalog: what anyone may see, signed in or not. A store's
 * list is `GET /api/stores/:id/catalog/products`.
 */
export const catalogRoutes = new Hono();

catalogRoutes.get(
  "/products/suggest",
  validate("query", suggestProductsQuerySchema),
  async (c) => {
    return ok(c, { items: await suggestCatalog(c.req.valid("query").q) });
  },
);

catalogRoutes.get(
  "/products",
  validate("query", searchProductsQuerySchema),
  async (c) => {
    return ok(c, await searchCatalog(c.req.valid("query")));
  },
);

catalogRoutes.get(
  "/products/:id",
  validate("param", idParamSchema),
  async (c) => {
    return ok(c, await getPublicProduct(c.req.valid("param").id));
  },
);

/**
 * One product, for its store's owner or an admin. Listing and creating are
 * under the store: `GET` and `POST /api/stores/:id/products`.
 */
export const productRoutes = new Hono();

// Admins only: every store's products.
productRoutes.get(
  "/",
  authenticate,
  validate("query", listAllProductsQuerySchema),
  async (c) => {
    return ok(c, await listAllProducts(c.get("actor"), c.req.valid("query")));
  },
);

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
