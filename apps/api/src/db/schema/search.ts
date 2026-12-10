import {
  bigserial,
  index,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const searchOutboxEntities = ["product", "category", "store"] as const;

export type SearchOutboxEntity = (typeof searchOutboxEntities)[number];

/**
 * Changes the search index has not seen yet. Database triggers on
 * `product`, `product_category` and `store` add a row in the same
 * transaction as the change, so no write path can forget the index. The
 * search sync worker reads, applies and deletes them.
 */
export const searchOutbox = pgTable(
  "search_outbox",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    entity: text("entity").$type<SearchOutboxEntity>().notNull(),
    entityId: text("entity_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("search_outbox_created_at_idx").on(table.createdAt)],
);
