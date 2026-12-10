import { Hono } from "hono";
import { authenticate } from "../../auth/session.js";
import { idParamSchema } from "../../http/list-query.js";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import {
  createProductSchema,
  listStoreProductsQuerySchema,
} from "../products/schemas.js";
import { createProduct, listStoreProducts } from "../products/service.js";
import {
  createStoreSchema,
  listStoresQuerySchema,
  ownerStoreSchema,
  slugParamSchema,
  updateStoreSchema,
} from "./schemas.js";
import {
  createOwnerStore,
  createStore,
  editStore,
  getOwnedStores,
  getStore,
  getStoreBySlug,
  getStores,
  removeStore,
} from "./service.js";

export const storeRoutes = new Hono();

storeRoutes.get("/", validate("query", listStoresQuerySchema), async (c) => {
  return ok(c, await getStores(c.req.valid("query")));
});

storeRoutes.get("/mine", authenticate, async (c) => {
  return ok(c, await getOwnedStores(c.get("actor")));
});

storeRoutes.get(
  "/slug/:slug",
  validate("param", slugParamSchema),
  async (c) => {
    return ok(c, await getStoreBySlug(c.req.valid("param").slug));
  },
);

storeRoutes.get("/:id", validate("param", idParamSchema), async (c) => {
  return ok(c, await getStore(c.req.valid("param").id));
});

storeRoutes.get(
  "/:id/products",
  authenticate,
  validate("param", idParamSchema),
  validate("query", listStoreProductsQuerySchema),
  async (c) => {
    return ok(
      c,
      await listStoreProducts(
        c.get("actor"),
        c.req.valid("param").id,
        c.req.valid("query"),
      ),
    );
  },
);

storeRoutes.post(
  "/:id/products",
  authenticate,
  validate("param", idParamSchema),
  validate("json", createProductSchema),
  async (c) => {
    return ok(
      c,
      await createProduct(
        c.get("actor"),
        c.req.valid("param").id,
        c.req.valid("json"),
      ),
      201,
    );
  },
);

storeRoutes.post(
  "/",
  authenticate,
  validate("json", createStoreSchema),
  async (c) => {
    return ok(c, await createStore(c.get("actor"), c.req.valid("json")), 201);
  },
);

storeRoutes.post(
  "/onboarding",
  authenticate,
  validate("json", ownerStoreSchema),
  async (c) => {
    return ok(
      c,
      await createOwnerStore(c.get("actor"), c.req.valid("json")),
      201,
    );
  },
);

storeRoutes.patch(
  "/:id",
  authenticate,
  validate("param", idParamSchema),
  validate("json", updateStoreSchema),
  async (c) => {
    return ok(
      c,
      await editStore(
        c.get("actor"),
        c.req.valid("param").id,
        c.req.valid("json"),
      ),
    );
  },
);

storeRoutes.delete(
  "/:id",
  authenticate,
  validate("param", idParamSchema),
  async (c) => {
    return ok(c, await removeStore(c.get("actor"), c.req.valid("param").id));
  },
);
