import { Hono } from "hono";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import {
  featuredProductsQuerySchema,
  featuredStoresQuerySchema,
} from "./schemas.js";
import { listFeaturedProducts, listFeaturedStores } from "./service.js";

/** What the home page features, best reviewed first. Public, mounted at `/api/featured`. */
export const featuredRoutes = new Hono();

featuredRoutes.get(
  "/stores",
  validate("query", featuredStoresQuerySchema),
  async (c) => {
    return ok(c, {
      items: await listFeaturedStores(c.req.valid("query").limit),
    });
  },
);

featuredRoutes.get(
  "/products",
  validate("query", featuredProductsQuerySchema),
  async (c) => {
    return ok(c, {
      items: await listFeaturedProducts(c.req.valid("query").limit),
    });
  },
);
