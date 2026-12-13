import {
  boolean,
  customType,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";
import { products } from "./catalog.js";

/** A Postgres full-text document. Only the database reads or writes it. */
const tsvector = customType<{ data: string }>({
  dataType() {
    return "tsvector";
  },
});

/**
 * One public product, as search shows it: an active, undeleted product of a
 * store that is not deleted. Database triggers on `product`,
 * `product_category` and `store` keep it in step in the same transaction as
 * every change (migration `0021`), so no write path can skip search and
 * nothing private is ever copied here.
 */
export const productSearch = pgTable(
  "product_search",
  {
    productId: text("product_id")
      .primaryKey()
      .references(() => products.id, { onDelete: "cascade" }),
    storeId: text("store_id").notNull(),
    storeName: varchar("store_name", { length: 150 }).notNull(),
    storeSlug: varchar("store_slug", { length: 180 }).notNull(),
    /** The admin category of the store, such as "Moda". */
    storeCategoryId: text("store_category_id"),
    categoryId: text("category_id"),
    categoryName: varchar("category_name", { length: 100 }),
    name: varchar("name", { length: 200 }).notNull(),
    /** The name lowercased without accents, for sorting A to Z. */
    nameSort: text("name_sort").notNull(),
    description: text("description"),
    sku: varchar("sku", { length: 100 }),
    price: numeric("price", { precision: 12, scale: 2, mode: "number" }),
    currency: varchar("currency", { length: 3 }),
    imageUrl: text("image_url"),
    /** The store tracks stock and has none left. */
    soldOut: boolean("sold_out").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
    /**
     * Spanish stems and plain words, without accents, weighted name (A),
     * category and SKU (B), store (C) and description (D).
     */
    document: tsvector("document").notNull(),
  },
  (table) => [
    index("product_search_document_idx").using("gin", table.document),
    index("product_search_store_id_idx").on(table.storeId, table.nameSort),
    index("product_search_category_name_idx").on(table.categoryName),
    index("product_search_store_category_id_idx").on(table.storeCategoryId),
  ],
);

/**
 * Every word that appears in a searchable product field, without accents.
 * Typo tolerance looks up near spellings here instead of scanning products.
 * Words are never removed: a stale word only expands a query to a term that
 * matches nothing.
 */
export const searchWords = pgTable("search_word", {
  word: text("word").primaryKey(),
});
