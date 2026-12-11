import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { products } from "./catalog.js";

/** The most characters a review's comment can have. */
export const maxReviewComment = 2000;

/**
 * A customer's star rating of a product, with an optional comment. Only a
 * customer with a completed order of the product can write one, and each
 * customer has one review per product: writing again edits it. The product's
 * and its store's `avg_rating` are recalculated whenever a review changes.
 */
export const productReviews = pgTable(
  "product_review",
  {
    id: text("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    rating: smallint("rating").notNull(),
    comment: text("comment"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("product_review_product_user_idx").on(
      table.productId,
      table.userId,
    ),
    index("product_review_product_created_idx").on(
      table.productId,
      table.createdAt,
    ),
    index("product_review_product_rating_idx").on(
      table.productId,
      table.rating,
    ),
    check("product_review_rating_check", sql`${table.rating} between 1 and 5`),
  ],
);
