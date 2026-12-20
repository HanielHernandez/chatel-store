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
import { type Currency, products, productVariants, stores } from "./catalog.js";
import { whatsappConversations } from "./whatsapp.js";

/**
 * pending -> accepted -> ready -> completed. The store can reject a pending
 * order, and the customer can cancel one while it is still pending.
 */
export const orderStatuses = [
  "pending",
  "accepted",
  "ready",
  "completed",
  "rejected",
  "cancelled",
] as const;

export type OrderStatus = (typeof orderStatuses)[number];

/** One step of an order's life: the status it moved to and when (ISO time). */
export type OrderStatusChange = { status: OrderStatus; at: string };

export const fulfillmentKinds = ["pickup", "delivery"] as const;

export type FulfillmentKind = (typeof fulfillmentKinds)[number];

/** Where an order was placed: the web checkout or the WhatsApp assistant. */
export const orderSources = ["web", "whatsapp"] as const;

export type OrderSource = (typeof orderSources)[number];

export const paymentMethods = ["transfer", "cash"] as const;

export type PaymentMethod = (typeof paymentMethods)[number];

/**
 * One customer's order from one store. Prices are copied from the products
 * when the order is placed, so later price changes don't alter it.
 */
export const orders = pgTable(
  "orders",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    /**
     * The buyer's account. Null for an order the WhatsApp assistant placed
     * for someone without one: their number is `contactPhone`.
     */
    customerId: text("customer_id").references(() => user.id, {
      onDelete: "restrict",
    }),
    source: varchar("source", { length: 10 })
      .$type<OrderSource>()
      .notNull()
      .default("web"),
    /** The WhatsApp chat the order came from, to tell the buyer about it. */
    whatsappConversationId: text("whatsapp_conversation_id").references(
      () => whatsappConversations.id,
      { onDelete: "set null" },
    ),
    status: varchar("status", { length: 20 })
      .$type<OrderStatus>()
      .notNull()
      .default("pending"),
    currency: varchar("currency", { length: 3 }).$type<Currency>().notNull(),
    subtotal: numeric("subtotal", {
      precision: 12,
      scale: 2,
      mode: "number",
    }).notNull(),
    /** What the store charges to deliver, set before it accepts the order. */
    deliveryFee: numeric("delivery_fee", {
      precision: 12,
      scale: 2,
      mode: "number",
    })
      .notNull()
      .default(0),
    /**
     * Any other change the store makes to the total before accepting: a
     * discount (negative) or an extra charge (positive), explained in
     * `adjustmentNote`.
     */
    adjustment: numeric("adjustment", {
      precision: 12,
      scale: 2,
      mode: "number",
    })
      .notNull()
      .default(0),
    adjustmentNote: varchar("adjustment_note", { length: 200 }),
    /** Subtotal plus delivery and adjustment. Final once the store accepts. */
    total: numeric("total", { precision: 12, scale: 2, mode: "number" })
      .notNull()
      .generatedAlwaysAs(sql`subtotal + delivery_fee + adjustment`),
    fulfillment: varchar("fulfillment", { length: 10 })
      .$type<FulfillmentKind>()
      .notNull(),
    deliveryAddress: text("delivery_address"),
    /** How the buyer said they will pay; null on orders from before it was asked. */
    paymentMethod: varchar("payment_method", {
      length: 10,
    }).$type<PaymentMethod>(),
    contactName: varchar("contact_name", { length: 120 }).notNull(),
    contactPhone: varchar("contact_phone", { length: 30 }).notNull(),
    notes: text("notes"),
    /** Every status the order has had, oldest first, starting with pending. */
    statusHistory: jsonb("status_history")
      .$type<OrderStatusChange[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** Set when the store archives a finished order; it leaves the board. */
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    /** The client's key for this checkout, so a retried submit returns the same order. */
    idempotencyKey: varchar("idempotency_key", { length: 100 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("orders_customer_idempotency_idx").on(
      table.customerId,
      table.idempotencyKey,
    ),
    // An order without an account (WhatsApp) is still placed only once.
    uniqueIndex("orders_guest_idempotency_idx")
      .on(table.idempotencyKey)
      .where(sql`${table.customerId} is null`),
    index("orders_store_created_idx").on(table.storeId, table.createdAt),
    index("orders_store_status_idx").on(table.storeId, table.status),
    index("orders_customer_created_idx").on(table.customerId, table.createdAt),
    check(
      "orders_status_check",
      sql`${table.status} in ('pending', 'accepted', 'ready', 'completed', 'rejected', 'cancelled')`,
    ),
    check("orders_source_check", sql`${table.source} in ('web', 'whatsapp')`),
    check(
      "orders_web_has_customer",
      sql`${table.source} <> 'web' or ${table.customerId} is not null`,
    ),
    check("orders_currency_check", sql`${table.currency} in ('NIO', 'USD')`),
    check(
      "orders_fulfillment_check",
      sql`${table.fulfillment} in ('pickup', 'delivery')`,
    ),
    check(
      "orders_payment_method_check",
      sql`${table.paymentMethod} in ('transfer', 'cash')`,
    ),
    check(
      "orders_delivery_has_address",
      sql`${table.fulfillment} <> 'delivery' or ${table.deliveryAddress} is not null`,
    ),
    check("orders_subtotal_nonnegative", sql`${table.subtotal} >= 0`),
    check("orders_delivery_fee_nonnegative", sql`${table.deliveryFee} >= 0`),
    check(
      "orders_total_nonnegative",
      sql`${table.subtotal} + ${table.deliveryFee} + ${table.adjustment} >= 0`,
    ),
  ],
);

/** A line of an order: the product as it was when the order was placed. */
export const orderItems = pgTable(
  "order_items",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    /** Null once the product is gone for good; the copied fields remain. */
    productId: text("product_id").references(() => products.id, {
      onDelete: "set null",
    }),
    /** The variant the customer chose; null when the product had none, or it is gone. */
    variantId: text("variant_id").references(() => productVariants.id, {
      onDelete: "set null",
    }),
    position: integer("position").notNull(),
    /** The product's name, with the variant's in parentheses when it had one. */
    name: varchar("name", { length: 200 }).notNull(),
    /** The chosen variant's name, copied; null when the product had none. */
    variantName: varchar("variant_name", { length: 100 }),
    imageUrl: text("image_url"),
    unitPrice: numeric("unit_price", {
      precision: 12,
      scale: 2,
      mode: "number",
    }).notNull(),
    quantity: integer("quantity").notNull(),
    /**
     * Units taken from the product's (or the variant's) stock when the order was placed: the
     * quantity when the store tracked stock, otherwise 0. Given back, and
     * reset to 0, when the order is rejected or cancelled.
     */
    reservedQuantity: integer("reserved_quantity").notNull().default(0),
    lineTotal: numeric("line_total", {
      precision: 12,
      scale: 2,
      mode: "number",
    }).notNull(),
  },
  (table) => [
    index("order_items_order_id_idx").on(table.orderId, table.position),
    check(
      "order_items_quantity_check",
      sql`${table.quantity} between 1 and 99`,
    ),
    check("order_items_unit_price_nonnegative", sql`${table.unitPrice} >= 0`),
  ],
);
