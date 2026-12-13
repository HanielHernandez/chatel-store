import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { stores } from "./catalog.js";

/**
 * A subscription plan and its limits. Plans are data: a new plan is a new
 * row, and changing a limit or a price is an UPDATE, with no code change.
 * A null limit means unlimited. Limits only block adding new things;
 * nothing a store already has is hidden or deleted when it is over a limit.
 */
export const plans = pgTable(
  "plan",
  {
    /** A short, stable slug such as "pro". */
    id: text("id").primaryKey(),
    name: varchar("name", { length: 60 }).notNull(),
    /** List price per month. */
    price: numeric("price", {
      precision: 12,
      scale: 2,
      mode: "number",
    }).notNull(),
    /** Promotional price per month, used for new invitations while set. */
    discountPrice: numeric("discount_price", {
      precision: 12,
      scale: 2,
      mode: "number",
    }),
    currency: varchar("currency", { length: 3 }).notNull().default("NIO"),
    /** Products a store can have (drafts and archived included). */
    maxProducts: integer("max_products"),
    maxImagesPerProduct: integer("max_images_per_product"),
    maxVariantsPerProduct: integer("max_variants_per_product"),
    /** Product photo storage per store, in MB. */
    maxStorageMb: integer("max_storage_mb"),
    /** Catalog imports (they use AI) per store per calendar month. */
    maxImportsPerMonth: integer("max_imports_per_month"),
    /** Offered when inviting a new owner. */
    active: boolean("active").default(true).notNull(),
    /** The plan of an owner without a subscription. Only one plan has it. */
    isDefault: boolean("is_default").default(false).notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("plan_single_default_idx")
      .on(table.isDefault)
      .where(sql`${table.isDefault}`),
    check("plan_price_nonnegative", sql`${table.price} >= 0`),
    check(
      "plan_discount_price_nonnegative",
      sql`${table.discountPrice} is null or ${table.discountPrice} >= 0`,
    ),
    check(
      "plan_limits_nonnegative",
      sql`coalesce(${table.maxProducts}, 0) >= 0 and coalesce(${table.maxImagesPerProduct}, 0) >= 0 and coalesce(${table.maxVariantsPerProduct}, 0) >= 0 and coalesce(${table.maxStorageMb}, 0) >= 0 and coalesce(${table.maxImportsPerMonth}, 0) >= 0`,
    ),
  ],
);

/**
 * A store owner's plan and the monthly price agreed with them, which can
 * differ from the plan's current price (launch discount). The limits apply
 * to each of the owner's stores.
 */
export const ownerSubscriptions = pgTable(
  "owner_subscription",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    planId: text("plan_id")
      .notNull()
      .references(() => plans.id, { onDelete: "restrict" }),
    price: numeric("price", {
      precision: 12,
      scale: 2,
      mode: "number",
    }).notNull(),
    currency: varchar("currency", { length: 3 }).notNull().default("NIO"),
    /** The bank transfer receipt of the first payment, when there was one. */
    paymentReference: varchar("payment_reference", { length: 100 }),
    startedAt: timestamp("started_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index("owner_subscription_plan_id_idx").on(table.planId)],
);

export const ownerInvitationStatuses = ["PENDING", "ACCEPTED"] as const;

export type OwnerInvitationStatus = (typeof ownerInvitationStatuses)[number];

/**
 * An invitation sent to a future store owner, with the plan they paid for
 * by bank transfer and the receipt. A pending invitation past `expires_at`
 * is expired; accepting it creates the owner's subscription.
 */
export const ownerInvitations = pgTable(
  "owner_invitation",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    planId: text("plan_id")
      .notNull()
      .references(() => plans.id, { onDelete: "restrict" }),
    /** The monthly price agreed when inviting. */
    price: numeric("price", {
      precision: 12,
      scale: 2,
      mode: "number",
    }).notNull(),
    currency: varchar("currency", { length: 3 }).notNull().default("NIO"),
    paymentReference: varchar("payment_reference", { length: 100 }).notNull(),
    status: varchar("status", { length: 20 })
      .$type<OwnerInvitationStatus>()
      .notNull()
      .default("PENDING"),
    invitedByUserId: text("invited_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    acceptedUserId: text("accepted_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("owner_invitation_created_at_idx").on(table.createdAt),
    index("owner_invitation_email_idx").on(sql`lower(${table.email})`),
    check(
      "owner_invitation_status_check",
      sql`${table.status} in ('PENDING', 'ACCEPTED')`,
    ),
  ],
);

/**
 * A product photo uploaded for a store, with its size, so the store's
 * storage use can be measured. Photos uploaded before this table existed
 * are not counted.
 */
export const storeUploads = pgTable(
  "store_upload",
  {
    /** The object key in public storage. */
    key: text("key").primaryKey(),
    url: text("url").notNull(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    bytes: integer("bytes").notNull(),
    uploadedByUserId: text("uploaded_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("store_upload_store_id_idx").on(table.storeId),
    index("store_upload_url_idx").on(table.url),
    check("store_upload_bytes_nonnegative", sql`${table.bytes} >= 0`),
  ],
);
