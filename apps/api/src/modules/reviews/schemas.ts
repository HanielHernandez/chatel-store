import { z } from "zod";
import { maxReviewComment } from "../../db/schema/reviews.js";
import { listQuerySchema } from "../../http/list-query.js";

export const reviewSorts = ["recent", "highest", "lowest"] as const;

export type ReviewSort = (typeof reviewSorts)[number];

export const listReviewsQuerySchema = z.object({
  page: listQuerySchema.shape.page,
  pageSize: z.preprocess(
    (value) => (value === undefined || value === "" ? 10 : value),
    z.coerce.number().int().min(1).max(50),
  ),
  sort: z.enum(reviewSorts).default("recent"),
});

export type ListReviewsQuery = z.infer<typeof listReviewsQuerySchema>;

export const saveReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z
    .string()
    .trim()
    .max(maxReviewComment)
    .nullish()
    .transform((value) => (value ? value : null)),
});

export type SaveReviewInput = z.infer<typeof saveReviewSchema>;

export type ReviewResponse = {
  id: string;
  rating: number;
  comment: string | null;
  author: { name: string; image: string | null };
  createdAt: string;
  updatedAt: string;
};

export type ReviewPageResponse = {
  items: ReviewResponse[];
  page: number;
  pageSize: number;
  total: number;
  avgRating: number | null;
  /** How many reviews have each star count, keyed "1" to "5". */
  distribution: Record<string, number>;
};

/** Whether the signed-in user can review a product, and their review if any. */
export type ReviewEligibilityResponse = {
  canReview: boolean;
  /** Set when `canReview` is false. */
  reason: "ORDER_REQUIRED" | null;
  review: ReviewResponse | null;
};
