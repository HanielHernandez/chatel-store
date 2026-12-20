import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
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
import { files } from "./files.js";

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
    /** The uploaded files of the logo and cover; their URLs are copied above. */
    logoFileId: text("logo_file_id").references((): AnyPgColumn => files.id, {
      onDelete: "set null",
    }),
    coverFileId: text("cover_file_id").references((): AnyPgColumn => files.id, {
      onDelete: "set null",
    }),
    phone: varchar("phone", { length: 30 }),
    whatsapp: varchar("whatsapp", { length: 30 }),
    email: text("email").notNull(),
    address: text("address"),
    /** The city or town buyers filter the store directory by. */
    city: varchar("city", { length: 80 }),
    latitude: numeric("latitude", { precision: 10, scale: 7, mode: "number" }),
    longitude: numeric("longitude", {
      precision: 10,
      scale: 7,
      mode: "number",
    }),
    openingHours: jsonb("opening_hours").$type<OpeningHours | null>(),
    /** Every price in the store is in this currency, and so is every order. */
    currency: varchar("currency", { length: 3 })
      .$type<Currency>()
      .notNull()
      .default("NIO"),
    /** How buyers can pay; at least one is true (checked by the API). */
    acceptsCash: boolean("accepts_cash").default(true).notNull(),
    acceptsTransfer: boolean("accepts_transfer").default(true).notNull(),
    /** The banks the store takes transfers in. */
    transferBanks: jsonb("transfer_banks")
      .$type<string[]>()
      .default(sql`'[]'::jsonb`)
      .notNull(),
    /** Added to every delivery order, in the store's currency. */
    deliveryFee: numeric("delivery_fee", {
      precision: 12,
      scale: 2,
      mode: "number",
    })
      .default(0)
      .notNull(),
    status: varchar("status", { length: 30 })
      .$type<StoreStatus>()
      .notNull()
      .default("DRAFT"),
    /** Why an admin suspended it, shown to the public; null otherwise. */
    statusReason: text("status_reason"),
    /**
     * Suspended because the owner's subscription expired, not by an admin's
     * decision: a renewal reactivates it.
     */
    suspendedForPayment: boolean("suspended_for_payment")
      .default(false)
      .notNull(),
    /** Average of the stars of its reviews; null until it has one. */
    avgRating: numeric("avg_rating", {
      precision: 3,
      scale: 2,
      mode: "number",
    }),
    reviewCount: integer("review_count").default(0).notNull(),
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
    index("store_city_idx").on(sql`lower(${table.city})`),
    check(
      "store_status_check",
      sql`${table.status} in ('DRAFT', 'ACTIVE', 'SUSPENDED', 'CLOSED')`,
    ),
    check("store_delivery_fee_nonnegative", sql`${table.deliveryFee} >= 0`),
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

/** The most product categories one store can have. */
export const maxProductCategories = 200;

/**
 * A store's own grouping of its products, such as "Bebidas" or "Postres".
 * Unlike `category`, which classifies stores and only admins edit, each
 * store's owner manages these, and imports can create them. Names are
 * unique per store, ignoring case and deleted categories.
 */
export const productCategories = pgTable(
  "product_category",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 100 }).notNull(),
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
    index("product_category_store_id_idx").on(table.storeId),
    uniqueIndex("product_category_store_name_active_idx")
      .on(table.storeId, sql`lower(${table.name})`)
      .where(sql`${table.deletedAt} is null`),
  ],
);

export const productStatuses = ["DRAFT", "ACTIVE", "ARCHIVED"] as const;

export type ProductStatus = (typeof productStatuses)[number];

export const currencies = ["NIO", "USD"] as const;

export type Currency = (typeof currencies)[number];

/**
 * A store's catalog product. A draft may lack a price while the owner
 * completes it; an active product must have one. A price always has a
 * currency.
 */
export const products = pgTable(
  "product",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 200 }).notNull(),
    description: text("description"),
    price: numeric("price", { precision: 12, scale: 2, mode: "number" }),
    currency: varchar("currency", { length: 3 }).$type<Currency>(),
    sku: varchar("sku", { length: 100 }),
    /** Units available; null when the store does not track stock. */
    stock: integer("stock"),
    /** One of the store's product categories; null when it has none. */
    categoryId: text("category_id").references(() => productCategories.id, {
      onDelete: "set null",
    }),
    /** Average of the stars of its reviews; null until it has one. */
    avgRating: numeric("avg_rating", {
      precision: 3,
      scale: 2,
      mode: "number",
    }),
    reviewCount: integer("review_count").default(0).notNull(),
    imageUrl: text("image_url"),
    status: varchar("status", { length: 20 })
      .$type<ProductStatus>()
      .notNull()
      .default("DRAFT"),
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
    index("product_store_id_idx").on(table.storeId),
    index("product_category_id_idx").on(table.categoryId),
    uniqueIndex("product_store_sku_active_idx")
      .on(table.storeId, sql`lower(${table.sku})`)
      .where(sql`${table.sku} is not null and ${table.deletedAt} is null`),
    check(
      "product_status_check",
      sql`${table.status} in ('DRAFT', 'ACTIVE', 'ARCHIVED')`,
    ),
    check(
      "product_currency_check",
      sql`${table.currency} is null or ${table.currency} in ('NIO', 'USD')`,
    ),
    check(
      "product_price_nonnegative",
      sql`${table.price} is null or ${table.price} >= 0`,
    ),
    check(
      "product_price_has_currency",
      sql`${table.price} is null or ${table.currency} is not null`,
    ),
    check(
      "product_active_has_price",
      sql`${table.status} <> 'ACTIVE' or ${table.price} is not null`,
    ),
    check(
      "product_stock_nonnegative",
      sql`${table.stock} is null or ${table.stock} >= 0`,
    ),
  ],
);

/** The most images one product can have. */
export const maxProductImages = 8;

/**
 * A product's images, in display order. Position 0 is the main image, the
 * product's thumbnail; `product.image_url` holds a copy of its URL so lists
 * need no join. The files live in public storage: only their URLs are here.
 */
export const productImages = pgTable(
  "product_image",
  {
    id: text("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    /** The uploaded file; null for an image saved before files were kept. */
    fileId: text("file_id").references((): AnyPgColumn => files.id, {
      onDelete: "set null",
    }),
    position: integer("position").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("product_image_product_position_idx").on(
      table.productId,
      table.position,
    ),
    check("product_image_position_nonnegative", sql`${table.position} >= 0`),
  ],
);

/** The most variants one product can have. */
export const maxProductVariants = 50;

/**
 * A choice of a product the buyer must pick, such as "Talla M" or "Rojo".
 * When a product has variants, each one keeps its own stock and the
 * product's own stock is not used. A variant without a price sells at the
 * product's price. Names are unique per product, ignoring case; the API
 * checks it, since a saved list can swap two names.
 */
export const productVariants = pgTable(
  "product_variant",
  {
    id: text("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 100 }).notNull(),
    /** Null: the product's price. */
    price: numeric("price", { precision: 12, scale: 2, mode: "number" }),
    /** Units available; null when the store does not track stock. */
    stock: integer("stock"),
    position: integer("position").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("product_variant_product_id_idx").on(table.productId, table.position),
    check(
      "product_variant_price_nonnegative",
      sql`${table.price} is null or ${table.price} >= 0`,
    ),
    check(
      "product_variant_stock_nonnegative",
      sql`${table.stock} is null or ${table.stock} >= 0`,
    ),
  ],
);
