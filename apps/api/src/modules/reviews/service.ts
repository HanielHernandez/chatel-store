import type { AuthUser } from "../../auth/session.js";
import { ApiError } from "../../http/errors.js";
import { findProduct } from "../products/repository.js";
import { findActiveStore } from "../stores/repository.js";
import {
  findReviewByUser,
  hasCompletedOrderOf,
  listReviews,
  type ReviewRow,
  ratingDistribution,
  saveReview,
} from "./repository.js";
import type {
  ListReviewsQuery,
  ReviewEligibilityResponse,
  ReviewPageResponse,
  ReviewResponse,
  SaveReviewInput,
} from "./schemas.js";

function toReview(row: ReviewRow): ReviewResponse {
  return {
    id: row.id,
    rating: row.rating,
    comment: row.comment,
    author: { name: row.authorName, image: row.authorImage },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** A product anyone can see: active, undeleted, in an active store. */
async function publicProduct(productId: string) {
  const product = await findProduct(productId);
  const store =
    product?.status === "ACTIVE"
      ? await findActiveStore(product.storeId)
      : null;
  if (!product || store?.status !== "ACTIVE") {
    throw new ApiError(404, "NOT_FOUND", "Product was not found.");
  }
  return product;
}

export async function listProductReviews(
  productId: string,
  query: ListReviewsQuery,
): Promise<ReviewPageResponse> {
  const product = await publicProduct(productId);
  const [rows, distribution] = await Promise.all([
    listReviews(product.id, query.sort, query.page, query.pageSize),
    ratingDistribution(product.id),
  ]);
  return {
    items: rows.map(toReview),
    page: query.page,
    pageSize: query.pageSize,
    total: product.reviewCount,
    avgRating: product.avgRating,
    distribution,
  };
}

export async function getReviewEligibility(
  actor: AuthUser,
  productId: string,
): Promise<ReviewEligibilityResponse> {
  const product = await publicProduct(productId);
  const [review, ordered] = await Promise.all([
    findReviewByUser(product.id, actor.id),
    hasCompletedOrderOf(actor.id, product.id),
  ]);
  return {
    canReview: ordered,
    reason: ordered ? null : "ORDER_REQUIRED",
    review: review ? toReview(review) : null,
  };
}

/**
 * Creates or edits the actor's review. Only a customer with a completed order
 * of the product can review it.
 */
export async function reviewProduct(
  actor: AuthUser,
  productId: string,
  input: SaveReviewInput,
): Promise<{ review: ReviewResponse; created: boolean }> {
  const product = await publicProduct(productId);

  if (!(await hasCompletedOrderOf(actor.id, product.id))) {
    throw new ApiError(
      403,
      "ORDER_REQUIRED",
      "You must order this product first.",
    );
  }

  const { created } = await saveReview({
    productId: product.id,
    storeId: product.storeId,
    userId: actor.id,
    rating: input.rating,
    comment: input.comment,
  });
  const saved = await findReviewByUser(product.id, actor.id);
  if (!saved) {
    throw new ApiError(500, "INTERNAL_ERROR", "The review was not saved.");
  }
  return { review: toReview(saved), created };
}
