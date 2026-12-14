import { sql } from "drizzle-orm";
import {
  check,
  date,
  integer,
  pgTable,
  primaryKey,
  text,
  varchar,
} from "drizzle-orm/pg-core";
import { stores } from "./catalog.js";

/**
 * A store's visits for one day in Nicaragua: one row per store and day,
 * however many visits there are, so the table stays small. Nothing about
 * the visitor is kept here.
 */
export const storeDailyStats = pgTable(
  "store_daily_stat",
  {
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    /** The day in America/Managua. */
    day: date("day", { mode: "string" }).notNull(),
    /** Times the store's page was opened. */
    storeViews: integer("store_views").notNull().default(0),
    /** Times one of its products' pages was opened. */
    productViews: integer("product_views").notNull().default(0),
    /** Different visitors that day, counted by `store_visitor_seen`. */
    visitors: integer("visitors").notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.storeId, table.day] }),
    check(
      "store_daily_stat_nonnegative",
      sql`${table.storeViews} >= 0 and ${table.productViews} >= 0 and ${table.visitors} >= 0`,
    ),
  ],
);

/**
 * Which visitors were already counted today, so a visitor counts once per
 * store and day. `visitor` is a keyed hash of the day, the store, the IP
 * and the browser: it can't be turned back into them, and it differs
 * between stores and days. Rows older than yesterday are deleted by the
 * daily cron.
 */
export const storeVisitorSeen = pgTable(
  "store_visitor_seen",
  {
    day: date("day", { mode: "string" }).notNull(),
    visitor: varchar("visitor", { length: 32 }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.day, table.visitor] })],
);
