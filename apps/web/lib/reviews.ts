import { apiRequest } from "@/lib/api";

export type ReviewSort = "recent" | "highest" | "lowest";

export type Review = {
  id: string;
  rating: number;
  comment: string | null;
  author: { name: string; image: string | null };
  createdAt: string;
  updatedAt: string;
};

export type ReviewPage = {
  items: Review[];
  page: number;
  pageSize: number;
  total: number;
  avgRating: number | null;
  /** How many reviews have each star count, keyed "1" to "5". */
  distribution: Record<string, number>;
};

export type ReviewEligibility = {
  canReview: boolean;
  reason: "ORDER_REQUIRED" | null;
  review: Review | null;
};

export const reviewPageSize = 5;

export function listReviews(
  productId: string,
  query: { page: number; sort: ReviewSort },
) {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(reviewPageSize),
    sort: query.sort,
  });
  return apiRequest<ReviewPage>(
    `/api/catalog/products/${encodeURIComponent(productId)}/reviews?${params}`,
  );
}

export function getReviewEligibility(productId: string) {
  return apiRequest<ReviewEligibility>(
    `/api/catalog/products/${encodeURIComponent(productId)}/reviews/me`,
  );
}

export function saveReview(
  productId: string,
  input: { rating: number; comment: string | null },
) {
  return apiRequest<Review>(
    `/api/catalog/products/${encodeURIComponent(productId)}/reviews/me`,
    { method: "PUT", body: JSON.stringify(input) },
  );
}
