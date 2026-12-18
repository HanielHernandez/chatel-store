import { apiRequest } from "@/lib/api";
import type { ProductCurrency } from "@/lib/products";

export type OrderStatus =
  | "pending"
  | "accepted"
  | "ready"
  | "completed"
  | "rejected"
  | "cancelled";

export type FulfillmentKind = "pickup" | "delivery";

export type PaymentMethod = "transfer" | "cash";

export const paymentMethodLabels: Record<PaymentMethod, string> = {
  transfer: "Transferencia",
  cash: "Efectivo",
};

export type Order = {
  id: string;
  status: OrderStatus;
  currency: ProductCurrency;
  /** Sum of the lines. */
  subtotal: number;
  /** Set by the store before accepting; 0 until then. */
  deliveryFee: number;
  /** Discount (negative) or extra charge (positive) set by the store. */
  adjustment: number;
  adjustmentNote: string | null;
  /** subtotal + deliveryFee + adjustment. Final once the store accepts. */
  total: number;
  fulfillment: FulfillmentKind;
  deliveryAddress: string | null;
  /** How the buyer said they will pay; null on older orders. */
  paymentMethod: PaymentMethod | null;
  contactName: string;
  contactPhone: string;
  /** The buyer's account email; null for a WhatsApp order without one. */
  customerEmail: string | null;
  /** Where it was placed. Missing on responses from an older API. */
  source?: "web" | "whatsapp";
  notes: string | null;
  store: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    phone: string | null;
    whatsapp: string | null;
    email: string;
    address: string | null;
  };
  /** Every status the order has had, oldest first. */
  statusHistory: { status: OrderStatus; at: string }[];
  items: {
    productId: string | null;
    variantId: string | null;
    /** The product's name, with the variant's in parentheses when it had one. */
    name: string;
    variantName: string | null;
    imageUrl: string | null;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }[];
  createdAt: string;
  archivedAt: string | null;
  updatedAt: string;
};

export type OrderPage = {
  items: Order[];
  page: number;
  pageSize: number;
  total: number;
};

export const orderStatusLabels: Record<OrderStatus, string> = {
  pending: "Pendiente",
  accepted: "Aceptado",
  ready: "Listo",
  completed: "Completado",
  rejected: "Rechazado",
  cancelled: "Cancelado",
};

/** What each status means for the customer, shown in a tooltip. */
export const orderStatusDescriptions: Record<OrderStatus, string> = {
  pending: "Enviaste el pedido. Esperamos que la tienda lo acepte.",
  accepted: "La tienda aceptó tu pedido y lo está preparando.",
  ready: "Tu pedido está listo para retirar o recibir.",
  completed: "Pedido entregado. ¡Ya podés reseñar los productos!",
  rejected: "La tienda no pudo atender este pedido.",
  cancelled: "Cancelaste este pedido.",
};

export const orderStatusClass: Record<OrderStatus, string> = {
  pending: "bg-amber-100 text-amber-900",
  accepted: "bg-sky-100 text-sky-900",
  ready: "bg-emerald-100 text-emerald-900",
  completed: "bg-brand text-white",
  rejected: "bg-red-100 text-red-900",
  cancelled: "bg-muted text-muted-foreground",
};

export type CreateOrderInput = {
  storeId: string;
  items: { productId: string; variantId?: string; quantity: number }[];
  fulfillment: FulfillmentKind;
  deliveryAddress?: string;
  paymentMethod?: PaymentMethod;
  contactName?: string;
  contactPhone: string;
  notes?: string;
};

/** The key makes a retried submit return the first order instead of a copy. */
export function createOrder(input: CreateOrderInput, idempotencyKey: string) {
  return apiRequest<Order>("/api/orders", {
    method: "POST",
    headers: { "idempotency-key": idempotencyKey },
    body: JSON.stringify(input),
  });
}

export function listMyOrders(page: number, pageSize = 10) {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });
  return apiRequest<OrderPage>(`/api/orders?${params}`);
}

export function getOrder(orderId: string) {
  return apiRequest<Order>(`/api/orders/${encodeURIComponent(orderId)}`);
}

export function cancelOrder(orderId: string) {
  return apiRequest<Order>(
    `/api/orders/${encodeURIComponent(orderId)}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ status: "cancelled" }),
    },
  );
}

export type StoreOrdersQuery = {
  status?: OrderStatus;
  q?: string;
  page?: number;
  pageSize?: number;
};

/** One page of a store's orders (archived ones excluded), optionally by status or client. */
export function listStoreOrders(storeId: string, query: StoreOrdersQuery) {
  const params = new URLSearchParams({
    page: String(query.page ?? 1),
    pageSize: String(query.pageSize ?? 20),
  });
  if (query.status) {
    params.set("status", query.status);
  }
  if (query.q?.trim()) {
    params.set("q", query.q.trim());
  }
  return apiRequest<OrderPage>(
    `/api/orders/stores/${encodeURIComponent(storeId)}?${params}`,
  );
}

/** One page of every store's orders, or of one store's. Admins only. */
export function listAllOrders(query: StoreOrdersQuery & { storeId?: string }) {
  const params = new URLSearchParams({
    page: String(query.page ?? 1),
    pageSize: String(query.pageSize ?? 20),
  });
  if (query.storeId) {
    params.set("storeId", query.storeId);
  }
  if (query.status) {
    params.set("status", query.status);
  }
  if (query.q?.trim()) {
    params.set("q", query.q.trim());
  }
  return apiRequest<OrderPage>(`/api/orders/admin?${params}`);
}

export function updateOrderStatus(orderId: string, status: OrderStatus) {
  return apiRequest<Order>(
    `/api/orders/${encodeURIComponent(orderId)}/status`,
    { method: "PATCH", body: JSON.stringify({ status }) },
  );
}

/** Takes every completed order off the store's board. */
export function archiveCompletedOrders(storeId: string) {
  return apiRequest<{ archived: number }>(
    `/api/orders/stores/${encodeURIComponent(storeId)}/archive-completed`,
    { method: "POST" },
  );
}

/** The moves a store can make from each status; mirrors the API. */
export const storeOrderMoves: Record<OrderStatus, OrderStatus[]> = {
  pending: ["accepted", "rejected"],
  accepted: ["ready", "completed"],
  ready: ["completed"],
  completed: [],
  rejected: [],
  cancelled: [],
};

/**
 * The store's delivery fee and adjustment (negative for a discount) for a
 * pending order. Once the order is accepted the total can't change.
 */
export type OrderPricingInput = {
  deliveryFee: number;
  adjustment: number;
  adjustmentNote?: string;
};

export function updateOrderPricing(orderId: string, input: OrderPricingInput) {
  return apiRequest<Order>(
    `/api/orders/${encodeURIComponent(orderId)}/pricing`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
}

/**
 * Whether the order's total is final: the store confirmed it by accepting.
 * While pending, the store may still add delivery or adjust it.
 */
export function isTotalFinal(order: Pick<Order, "status">): boolean {
  return (
    order.status === "accepted" ||
    order.status === "ready" ||
    order.status === "completed"
  );
}

/** "Total final" once confirmed, "Total por confirmar" while pending. */
export function orderTotalLabel(order: Pick<Order, "status">): string {
  if (isTotalFinal(order)) {
    return "Total final";
  }
  return order.status === "pending" ? "Total por confirmar" : "Total";
}
