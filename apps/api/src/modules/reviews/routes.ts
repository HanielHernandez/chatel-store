import { Hono } from "hono";
import { authenticate } from "../../auth/session.js";
import { idParamSchema } from "../../http/list-query.js";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import { listReviewsQuerySchema, saveReviewSchema } from "./schemas.js";
import {
  getReviewEligibility,
  listProductReviews,
  reviewProduct,
} from "./service.js";

/** A product's reviews, mounted at `/api/catalog/products`. */
export const reviewRoutes = new Hono();

reviewRoutes.get(
  "/:id/reviews",
  validate("param", idParamSchema),
  validate("query", listReviewsQuerySchema),
  async (c) => {
    return ok(
      c,
      await listProductReviews(c.req.valid("param").id, c.req.valid("query")),
    );
  },
);

reviewRoutes.get(
  "/:id/reviews/me",
  authenticate,
  validate("param", idParamSchema),
  async (c) => {
    return ok(
      c,
      await getReviewEligibility(c.get("actor"), c.req.valid("param").id),
    );
  },
);

reviewRoutes.put(
  "/:id/reviews/me",
  authenticate,
  validate("param", idParamSchema),
  validate("json", saveReviewSchema),
  async (c) => {
    const { review, created } = await reviewProduct(
      c.get("actor"),
      c.req.valid("param").id,
      c.req.valid("json"),
    );
    return ok(c, review, created ? 201 : 200);
  },
);
