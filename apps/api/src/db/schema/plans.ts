import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";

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
    /**
     * The end of the time paid for. Each payment an admin registers moves
     * it forward; once it passes, the owner's stores are suspended.
     */
    paidUntil: timestamp("paid_until", { withTimezone: true })
      .default(sql`now() + interval '1 month'`)
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("owner_subscription_plan_id_idx").on(table.planId),
    index("owner_subscription_paid_until_idx").on(table.paidUntil),
  ],
);

/**
 * A payment an owner made by bank transfer, as an admin registered it. The
 * first one comes from the invitation; later ones are renewals.
 */
export const subscriptionPayments = pgTable(
  "subscription_payment",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    planId: text("plan_id")
      .notNull()
      .references(() => plans.id, { onDelete: "restrict" }),
    months: integer("months").notNull(),
    amount: numeric("amount", {
      precision: 12,
      scale: 2,
      mode: "number",
    }).notNull(),
    currency: varchar("currency", { length: 3 }).notNull().default("NIO"),
    paymentReference: varchar("payment_reference", { length: 100 }),
    note: varchar("note", { length: 300 }),
    /** What `paid_until` was before and after this payment. */
    periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
    periodEnd: timestamp("period_end", { withTimezone: true }).notNull(),
    recordedByUserId: text("recorded_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("subscription_payment_user_id_idx").on(table.userId, table.createdAt),
    check(
      "subscription_payment_months_check",
      sql`${table.months} between 1 and 24`,
    ),
    check("subscription_payment_amount_check", sql`${table.amount} >= 0`),
  ],
);

export const subscriptionNoticeKinds = [
  "EXPIRES_IN_7_DAYS",
  "EXPIRES_IN_1_DAY",
  "SUSPENDED",
] as const;

export type SubscriptionNoticeKind = (typeof subscriptionNoticeKinds)[number];

/**
 * Each expiry notice sent to an owner, once per `paid_until`: a renewal
 * moves `paid_until`, so the next period gets its own notices. A
 * SUSPENDED row also means the stores were already suspended for it.
 */
export const subscriptionNotices = pgTable(
  "subscription_notice",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: varchar("kind", { length: 30 })
      .$type<SubscriptionNoticeKind>()
      .notNull(),
    paidUntil: timestamp("paid_until", { withTimezone: true }).notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.kind, table.paidUntil] }),
    check(
      "subscription_notice_kind_check",
      sql`${table.kind} in ('EXPIRES_IN_7_DAYS', 'EXPIRES_IN_1_DAY', 'SUSPENDED')`,
    ),
  ],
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
