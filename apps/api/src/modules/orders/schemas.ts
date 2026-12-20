import { z } from "zod";
import type { Currency } from "../../db/schema/catalog.js";
import {
  type FulfillmentKind,
  fulfillmentKinds,
  type OrderSource,
  type OrderStatus,
  type OrderStatusChange,
  orderStatuses,
  type PaymentMethod,
  paymentMethods,
} from "../../db/schema/orders.js";

/** The most lines one order can have. */
export const maxOrderItems = 50;

/** The most units of one product in an order. */
export const maxItemQuantity = 99;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : null));

/**
 * What the client sends to place an order. Only product and variant ids
 * and quantities: names, prices and the currency always come from the
 * database. A product with variants needs `variantId`, and may appear once
 * per variant.
 */
export const createOrderSchema = z
  .object({
    storeId: z.uuid(),
    items: z
      .array(
        z.object({
          productId: z.uuid(),
          variantId: z.uuid().nullable().optional().default(null),
          quantity: z.number().int().min(1).max(maxItemQuantity),
        }),
      )
      .min(1, { error: "El pedido no tiene productos." })
      .max(maxOrderItems),
    fulfillment: z.enum(fulfillmentKinds),
    /** Optional so a web app from before it was asked can still order. */
    paymentMethod: z.enum(paymentMethods).optional(),
    deliveryAddress: optionalText(500),
    /** Defaults to the signed-in user's account name. */
    contactName: z.string().trim().min(1).max(120).optional(),
    contactPhone: z
      .string()
      .trim()
      .regex(/^\+?[\d\s()-]{7,30}$/, { error: "Escribí un teléfono válido." }),
    notes: optionalText(1000),
  })
  .superRefine((order, ctx) => {
    if (order.fulfillment === "delivery" && !order.deliveryAddress) {
      ctx.addIssue({
        code: "custom",
        path: ["deliveryAddress"],
        message: "Escribí la dirección de entrega.",
      });
    }
    const seen = new Set<string>();
    order.items.forEach((item, index) => {
      const key = `${item.productId}:${item.variantId ?? ""}`;
      if (seen.has(key)) {
        ctx.addIssue({
          code: "custom",
          path: ["items", index, "productId"],
          message: "Este producto ya está en el pedido.",
        });
      }
      seen.add(key);
    });
  });

export type CreateOrderInput = z.infer<typeof createOrderSchema>;

/** The `Idempotency-Key` header: one per checkout, reused when the client retries. */
export const idempotencyHeaderSchema = z.object({
  "idempotency-key": z
    .string()
    .trim()
    .min(8)
    .max(100)
    .regex(/^[\w-]+$/),
});

export const listOrdersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  status: z.enum(orderStatuses).optional(),
  /** Store board only: matches the client's name, phone or email. */
  q: z.string().trim().max(100).optional(),
  /** Store board only: include archived orders. They are hidden by default. */
  archived: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
});

export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;

/** Every store's orders, for admins; `storeId` narrows them to one. */
export const listAllOrdersQuerySchema = listOrdersQuerySchema
  .pick({ page: true, pageSize: true, status: true, q: true })
  .extend({ storeId: z.uuid().optional() });

export type ListAllOrdersQuery = z.infer<typeof listAllOrdersQuerySchema>;

/** The statuses a store can move an order to; a customer can only cancel. */
export const updateOrderStatusSchema = z.object({
  status: z.enum(["accepted", "ready", "completed", "rejected", "cancelled"]),
});

/** A money amount with at most two decimals. */
const money = (min: number) =>
  z
    .number()
    .min(min)
    .max(9_999_999)
    .refine((value) => Math.abs(Math.round(value * 100) - value * 100) < 1e-6, {
      error: "Usá como máximo dos decimales.",
    });

/**
 * What the store sets before accepting an order: a delivery fee and an
 * adjustment (negative for a discount), with a note for the customer.
 */
export const updateOrderPricingSchema = z
  .object({
    deliveryFee: money(0).default(0),
    adjustment: money(-9_999_999).default(0),
    adjustmentNote: optionalText(200),
  })
  .superRefine((pricing, ctx) => {
    if (pricing.adjustment !== 0 && !pricing.adjustmentNote) {
      ctx.addIssue({
        code: "custom",
        path: ["adjustmentNote"],
        message: "Explicale al cliente el motivo del ajuste.",
      });
    }
  });

export type UpdateOrderPricingInput = z.infer<typeof updateOrderPricingSchema>;

export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;

export type OrderItemResponse = {
  productId: string | null;
  variantId: string | null;
  /** The product's name, with the variant's in parentheses when it had one. */
  name: string;
  /** The chosen variant's name; null when the product had none. */
  variantName: string | null;
  imageUrl: string | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
};

export type OrderResponse = {
  id: string;
  status: OrderStatus;
  currency: Currency;
  /** Sum of the lines, at the prices of when the order was placed. */
  subtotal: number;
  /** Set by the store before accepting; 0 until then. */
  deliveryFee: number;
  /** Discount (negative) or extra charge (positive) set by the store. */
  adjustment: number;
  adjustmentNote: string | null;
  /** subtotal + deliveryFee + adjustment. Final once the order is accepted. */
  total: number;
  fulfillment: FulfillmentKind;
  deliveryAddress: string | null;
  paymentMethod: PaymentMethod | null;
  contactName: string;
  contactPhone: string;
  /** The buyer's account email; null for a WhatsApp order without one. */
  customerEmail: string | null;
  /** Where it was placed: the web checkout or the WhatsApp assistant. */
  source: OrderSource;
  notes: string | null;
  store: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    phone: string | null;
    /** The store's WhatsApp number as the owner typed it. */
    whatsapp: string | null;
    email: string;
    address: string | null;
  };
  /** Oldest first. Orders from before history was kept get what is known. */
  statusHistory: OrderStatusChange[];
  items: OrderItemResponse[];
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
};
