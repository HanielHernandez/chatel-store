import { env } from "../../config/env.js";
import { createResend } from "./client.js";

export type NewOrderEmail = {
  to: string;
  storeName: string;
  orderId: string;
  customerName: string;
  /** Null for an order from the WhatsApp assistant (no account). */
  customerEmail: string | null;
  contactName: string;
  contactPhone: string;
  fulfillment: "pickup" | "delivery";
  deliveryAddress: string | null;
  notes: string | null;
  currency: string;
  subtotal: number;
  deliveryFee: number;
  total: number;
  paymentMethod: "transfer" | "cash" | null;
  items: { name: string; quantity: number; lineTotal: number }[];
};

type Message = { to: string; replyTo: string; subject: string; text: string };

/** Sends one message. Returns false, without throwing, on any failure. */
async function deliver(orderId: string, message: Message): Promise<boolean> {
  if (env.NODE_ENV === "test") {
    return true;
  }
  if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL) {
    console.warn("Order email skipped: email is not configured.");
    return false;
  }
  try {
    const resend = createResend();
    const { error } = await resend.emails.send({
      from: env.RESEND_FROM_EMAIL,
      ...message,
    });
    if (error) {
      console.error(`Order email failed for order ${orderId}.`);
      return false;
    }
    return true;
  } catch {
    console.error(`Order email failed for order ${orderId}.`);
    return false;
  }
}

function summary(order: NewOrderEmail): string[] {
  const money = (amount: number) => `${order.currency} ${amount.toFixed(2)}`;
  return [
    ...order.items.map(
      (item) => `- ${item.quantity} × ${item.name}: ${money(item.lineTotal)}`,
    ),
    "",
    ...(order.deliveryFee > 0
      ? [
          `Subtotal: ${money(order.subtotal)}`,
          `Envío: ${money(order.deliveryFee)}`,
        ]
      : []),
    `Total: ${money(order.total)}`,
    ...(order.paymentMethod
      ? [
          `Pago: ${order.paymentMethod === "cash" ? "efectivo" : "transferencia"}`,
        ]
      : []),
    "",
    `Contacto: ${order.contactName}, ${order.contactPhone}`,
    order.fulfillment === "delivery"
      ? `Entrega a domicilio: ${order.deliveryAddress}`
      : "Retiro en la tienda",
    ...(order.notes ? [`Notas: ${order.notes}`] : []),
  ];
}

/**
 * Tells a store's owner that an order is waiting. Returns false, without
 * throwing, when email is not configured or sending fails: the order is
 * already saved and must not fail because of its notification.
 */
export function sendNewOrderEmail(order: NewOrderEmail): Promise<boolean> {
  return deliver(order.orderId, {
    to: order.to,
    replyTo: order.customerEmail ?? order.to,
    subject: `Nuevo pedido para ${order.storeName}`,
    text: [
      `Recibiste un pedido nuevo en ${order.storeName}. Está pendiente de tu respuesta.`,
      "",
      ...summary(order),
      order.customerEmail
        ? `Cliente: ${order.customerName} (${order.customerEmail})`
        : `Cliente: ${order.customerName} (por WhatsApp, ${order.contactPhone})`,
      "",
      "Ingresá a tu panel de Chatel para aceptar o rechazar el pedido.",
    ].join("\n"),
  });
}

/**
 * Confirms to the customer that their order was sent. `order.to` is the
 * store owner, used as the reply address. Never throws.
 */
export function sendOrderReceivedEmail(order: NewOrderEmail): Promise<boolean> {
  if (!order.customerEmail) {
    return Promise.resolve(false);
  }
  return deliver(order.orderId, {
    to: order.customerEmail,
    replyTo: order.to,
    subject: `Recibimos tu pedido en ${order.storeName}`,
    text: [
      `Hola ${order.customerName}, tu pedido en ${order.storeName} fue enviado. La tienda te responderá pronto.`,
      "",
      ...summary(order),
    ].join("\n"),
  });
}
