import { randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import { user } from "../../db/schema/auth.js";
import { products, stores } from "../../db/schema/catalog.js";
import { orderItems, orders } from "../../db/schema/orders.js";
import { productReviews } from "../../db/schema/reviews.js";
import type { ReviewSort } from "./schemas.js";

export type ReviewRow = {
  id: string;
  rating: number;
  comment: string | null;
  authorName: string;
  authorImage: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const selection = {
  id: productReviews.id,
  rating: productReviews.rating,
  comment: productReviews.comment,
  authorName: user.name,
  authorImage: user.image,
  createdAt: productReviews.createdAt,
  updatedAt: productReviews.updatedAt,
};

function orderBy(sort: ReviewSort) {
  switch (sort) {
    case "highest":
      return [
        desc(productReviews.rating),
        desc(productReviews.createdAt),
        asc(productReviews.id),
      ];
    case "lowest":
      return [
        asc(productReviews.rating),
        desc(productReviews.createdAt),
        asc(productReviews.id),
      ];
    default:
      return [desc(productReviews.createdAt), asc(productReviews.id)];
  }
}

export async function listReviews(
  productId: string,
  sort: ReviewSort,
  page: number,
  pageSize: number,
): Promise<ReviewRow[]> {
  return db
    .select(selection)
    .from(productReviews)
    .innerJoin(user, eq(productReviews.userId, user.id))
    .where(eq(productReviews.productId, productId))
    .orderBy(...orderBy(sort))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
}

export async function findReviewByUser(
  productId: string,
  userId: string,
): Promise<ReviewRow | null> {
  const [row] = await db
    .select(selection)
    .from(productReviews)
    .innerJoin(user, eq(productReviews.userId, user.id))
    .where(
      and(
        eq(productReviews.productId, productId),
        eq(productReviews.userId, userId),
      ),
    );
  return row ?? null;
}

/** The count of reviews for each star rating of a product. */
export async function ratingDistribution(
  productId: string,
): Promise<Record<string, number>> {
  const rows = await db
    .select({ rating: productReviews.rating, total: count() })
    .from(productReviews)
    .where(eq(productReviews.productId, productId))
    .groupBy(productReviews.rating);
  const distribution: Record<string, number> = {
    "1": 0,
    "2": 0,
    "3": 0,
    "4": 0,
    "5": 0,
  };
  for (const row of rows) {
    distribution[String(row.rating)] = row.total;
  }
  return distribution;
}

/** Whether the user has a completed order that includes the product. */
export async function hasCompletedOrderOf(
  userId: string,
  productId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: orders.id })
    .from(orders)
    .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
    .where(
      and(
        eq(orders.customerId, userId),
        eq(orders.status, "completed"),
        eq(orderItems.productId, productId),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/**
 * Saves the user's review of a product (a second one replaces the first) and
 * recalculates the product's and its store's `avg_rating` and `review_count`
 * in the same transaction. The product and store rows are locked, product
 * first, so concurrent reviews cannot write stale averages.
 */
export async function saveReview(input: {
  productId: string;
  storeId: string;
  userId: string;
  rating: number;
  comment: string | null;
}): Promise<{ created: boolean }> {
  return db.transaction(async (tx) => {
    await tx
      .select({ id: products.id })
      .from(products)
      .where(eq(products.id, input.productId))
      .for("update");
    await tx
      .select({ id: stores.id })
      .from(stores)
      .where(eq(stores.id, input.storeId))
      .for("update");

    const [existing] = await tx
      .select({ id: productReviews.id })
      .from(productReviews)
      .where(
        and(
          eq(productReviews.productId, input.productId),
          eq(productReviews.userId, input.userId),
        ),
      );

    if (existing) {
      await tx
        .update(productReviews)
        .set({ rating: input.rating, comment: input.comment })
        .where(eq(productReviews.id, existing.id));
    } else {
      await tx.insert(productReviews).values({
        id: randomUUID(),
        productId: input.productId,
        userId: input.userId,
        rating: input.rating,
        comment: input.comment,
      });
    }

    await tx
      .update(products)
      .set({
        avgRating: sql`(select round(avg(${productReviews.rating})::numeric, 2) from ${productReviews} where ${productReviews.productId} = ${input.productId})`,
        reviewCount: sql`(select count(*)::int from ${productReviews} where ${productReviews.productId} = ${input.productId})`,
      })
      .where(eq(products.id, input.productId));

    // A store's rating is the average of every review of its products.
    await tx
      .update(stores)
      .set({
        avgRating: sql`(select round(avg(r.rating)::numeric, 2) from ${productReviews} r join ${products} p on p.id = r.product_id where p.store_id = ${input.storeId})`,
        reviewCount: sql`(select count(*)::int from ${productReviews} r join ${products} p on p.id = r.product_id where p.store_id = ${input.storeId})`,
      })
      .where(eq(stores.id, input.storeId));

    return { created: !existing };
  });
}
