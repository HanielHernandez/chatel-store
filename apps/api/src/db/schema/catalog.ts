import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";

export const storeStatuses = [
  "DRAFT",
  "ACTIVE",
  "SUSPENDED",
  "CLOSED",
] as const;

export type StoreStatus = (typeof storeStatuses)[number];

export const weekdays = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

export type Weekday = (typeof weekdays)[number];

/**
 * Days that share the same hours. Times are "HH:MM" in the store's local
 * time. When `close` is earlier than `open`, the store closes the next day.
 */
export type ScheduleGroup = {
  days: Weekday[];
  open: string;
  close: string;
};

/**
 * A store's weekly hours. A day in no group is closed. `null` on the store
 * means the hours were never given.
 */
export type OpeningHours = ScheduleGroup[];

export const categories = pgTable(
  "category",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
    deletedAt: timestamp("deleted_at"),
  },
  (table) => [
    uniqueIndex("category_name_active_idx")
      .on(sql`lower(${table.name})`)
      .where(sql`${table.deletedAt} is null`),
    index("category_sort_order_idx").on(table.sortOrder),
  ],
);

export const stores = pgTable(
  "store",
  {
    id: text("id").primaryKey(),
    name: varchar("name", { length: 150 }).notNull(),
    slug: varchar("slug", { length: 180 }).notNull().unique(),
    description: text("description"),
    logoUrl: text("logo_url"),
    coverImageUrl: text("cover_image_url"),
    phone: varchar("phone", { length: 30 }),
    whatsapp: varchar("whatsapp", { length: 30 }),
    email: text("email").notNull(),
    address: text("address"),
    latitude: numeric("latitude", { precision: 10, scale: 7, mode: "number" }),
    longitude: numeric("longitude", {
      precision: 10,
      scale: 7,
      mode: "number",
    }),
    openingHours: jsonb("opening_hours").$type<OpeningHours | null>(),
    status: varchar("status", { length: 30 })
      .$type<StoreStatus>()
      .notNull()
      .default("DRAFT"),
    categoryId: text("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    sortOrder: integer("sort_order").default(0).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    index("store_owner_user_id_idx").on(table.ownerUserId),
    index("store_category_id_idx").on(table.categoryId),
    index("store_sort_order_idx").on(table.sortOrder),
    check(
      "store_status_check",
      sql`${table.status} in ('DRAFT', 'ACTIVE', 'SUSPENDED', 'CLOSED')`,
    ),
    check(
      "store_latitude_range",
      sql`${table.latitude} is null or (${table.latitude} >= -90 and ${table.latitude} <= 90)`,
    ),
    check(
      "store_longitude_range",
      sql`${table.longitude} is null or (${table.longitude} >= -180 and ${table.longitude} <= 180)`,
    ),
  ],
);
