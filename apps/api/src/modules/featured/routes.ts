import { Hono } from "hono";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import {
  bestSellersQuerySchema,
  featuredProductsQuerySchema,
  featuredStoresQuerySchema,
} from "./schemas.js";
import {
  listBestSellers,
  listFeaturedProducts,
  listFeaturedStores,
} from "./service.js";

/** What the home page features, best reviewed and best selling. Public, mounted at `/api/featured`. */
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

featuredRoutes.get(
  "/best-sellers",
  validate("query", bestSellersQuerySchema),
  async (c) => {
    return ok(c, {
      items: await listBestSellers(c.req.valid("query").limit),
    });
  },
);
