import { Hono } from "hono";
import { authenticate, optionalUser } from "../../auth/session.js";
import { ApiError } from "../../http/errors.js";
import { idParamSchema } from "../../http/list-query.js";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import { getStoreUsage } from "../plans/service.js";
import {
  createProductCategorySchema,
  reorderProductCategoriesSchema,
} from "../product-categories/schemas.js";
import {
  createProductCategory,
  listProductCategories,
  reorderProductCategories,
} from "../product-categories/service.js";
import {
  createProductSchema,
  listCatalogProductsQuerySchema,
  listStoreProductsQuerySchema,
} from "../products/schemas.js";
import {
  createProduct,
  listCatalog,
  listCatalogCategoriesOf,
  listStoreProducts,
} from "../products/service.js";
import { suggestProductFromPhoto } from "../products/suggestion.js";
import { storeStatsQuerySchema } from "../stats/schemas.js";
import { getStoreStats } from "../stats/service.js";
import {
  createStoreSchema,
  listStoresQuerySchema,
  ownerStoreSchema,
  slugParamSchema,
  storeDirectoryQuerySchema,
  storeStatusSchema,
  updateStoreSchema,
} from "./schemas.js";
import {
  createOwnerStore,
  createStore,
  editStore,
  getOwnedStores,
  getStore,
  getStoreBySlug,
  getStoreDirectory,
  getStores,
  removeStore,
  setStoreStatus,
} from "./service.js";

export const storeRoutes = new Hono();

storeRoutes.get("/", validate("query", listStoresQuerySchema), async (c) => {
  return ok(c, await getStores(await optionalUser(c), c.req.valid("query")));
});

// Public: active stores by city, category or name, plus the cities to filter by.
storeRoutes.get(
  "/directory",
  validate("query", storeDirectoryQuerySchema),
  async (c) => {
    return ok(c, await getStoreDirectory(c.req.valid("query")));
  },
);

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
  return ok(c, await getStore(await optionalUser(c), c.req.valid("param").id));
});

// The public catalog: active products only, no sign-in needed.
storeRoutes.get(
  "/:id/catalog/products",
  validate("param", idParamSchema),
  validate("query", listCatalogProductsQuerySchema),
  async (c) => {
    return ok(
      c,
      await listCatalog(c.req.valid("param").id, c.req.valid("query")),
    );
  },
);

storeRoutes.get(
  "/:id/catalog/categories",
  validate("param", idParamSchema),
  async (c) => {
    return ok(c, await listCatalogCategoriesOf(c.req.valid("param").id));
  },
);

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

// The store's plan, its limits and how much of them it uses.
storeRoutes.get(
  "/:id/plan-usage",
  authenticate,
  validate("param", idParamSchema),
  async (c) => {
    return ok(c, await getStoreUsage(c.get("actor"), c.req.valid("param").id));
  },
);

storeRoutes.get(
  "/:id/product-categories",
  authenticate,
  validate("param", idParamSchema),
  async (c) => {
    return ok(
      c,
      await listProductCategories(c.get("actor"), c.req.valid("param").id),
    );
  },
);

storeRoutes.post(
  "/:id/product-categories",
  authenticate,
  validate("param", idParamSchema),
  validate("json", createProductCategorySchema),
  async (c) => {
    return ok(
      c,
      await createProductCategory(
        c.get("actor"),
        c.req.valid("param").id,
        c.req.valid("json"),
      ),
      201,
    );
  },
);

// The new order of all the store's categories, first to last.
storeRoutes.put(
  "/:id/product-categories/order",
  authenticate,
  validate("param", idParamSchema),
  validate("json", reorderProductCategoriesSchema),
  async (c) => {
    return ok(
      c,
      await reorderProductCategories(
        c.get("actor"),
        c.req.valid("param").id,
        c.req.valid("json"),
      ),
    );
  },
);

// Visits and orders per day, for the store's owner or an admin.
storeRoutes.get(
  "/:id/stats",
  authenticate,
  validate("param", idParamSchema),
  validate("query", storeStatsQuerySchema),
  async (c) => {
    return ok(
      c,
      await getStoreStats(
        c.get("actor"),
        c.req.valid("param").id,
        c.req.valid("query"),
      ),
    );
  },
);

// One photo in, a product's suggested details out. Nothing is saved.
storeRoutes.post(
  "/:id/product-suggestion",
  authenticate,
  validate("param", idParamSchema),
  async (c) => {
    const body = await c.req.parseBody();
    if (!(body.file instanceof File)) {
      throw new ApiError(400, "VALIDATION_ERROR", "Elegí una imagen.");
    }
    return ok(
      c,
      await suggestProductFromPhoto(
        c.get("actor"),
        c.req.valid("param").id,
        body.file,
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

storeRoutes.patch(
  "/:id/status",
  authenticate,
  validate("param", idParamSchema),
  validate("json", storeStatusSchema),
  async (c) => {
    return ok(
      c,
      await setStoreStatus(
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
