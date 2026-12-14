import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { files } from "./files.js";

/**
 * The notice bar at the top of every public page. There is one row, with
 * id "main". It shows only while `visible` is on and now is between its
 * dates (an empty date means no limit on that side).
 */
export const siteNotice = pgTable(
  "site_notice",
  {
    id: text("id").primaryKey(),
    message: varchar("message", { length: 200 }).notNull(),
    /** A path on the site ("/terms") or an https URL. */
    linkUrl: text("link_url"),
    linkLabel: varchar("link_label", { length: 40 }),
    visible: boolean("visible").notNull().default(true),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedByUserId: text("updated_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    check(
      "site_notice_dates_check",
      sql`${table.startsAt} is null or ${table.endsAt} is null or ${table.startsAt} < ${table.endsAt}`,
    ),
  ],
);

/**
 * A slide of the home page carousel. With an image, the image is the
 * slide; without one, its texts show on the brand colors. The carousel
 * shows the active slides whose dates include now, by `sortOrder`.
 */
export const siteBanners = pgTable(
  "site_banner",
  {
    id: text("id").primaryKey(),
    /** The small line above the title, such as "Moda". */
    kicker: varchar("kicker", { length: 40 }),
    title: varchar("title", { length: 80 }),
    text: varchar("text", { length: 200 }),
    /** A path on the site ("/stores/x", "#tiendas") or an https URL. */
    linkUrl: text("link_url"),
    linkLabel: varchar("link_label", { length: 30 }),
    imageUrl: text("image_url"),
    imageFileId: text("image_file_id").references(() => files.id, {
      onDelete: "set null",
    }),
    /** Shown instead of `imageUrl` on small screens. */
    mobileImageUrl: text("mobile_image_url"),
    mobileImageFileId: text("mobile_image_file_id").references(() => files.id, {
      onDelete: "set null",
    }),
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("site_banner_sort_order_idx").on(table.sortOrder),
    check(
      "site_banner_dates_check",
      sql`${table.startsAt} is null or ${table.endsAt} is null or ${table.startsAt} < ${table.endsAt}`,
    ),
    check(
      "site_banner_content_check",
      sql`${table.imageUrl} is not null or ${table.title} is not null`,
    ),
  ],
);
