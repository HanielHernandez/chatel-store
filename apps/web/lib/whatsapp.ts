import type { Order } from "@/lib/orders";
import { formatProductPrice } from "@/lib/products";

/**
 * WhatsApp needs the country code. A Nicaraguan number saved with its 8
 * local digits gets 505 in front; longer numbers already carry a code.
 */
export function whatsappNumber(value: string | null): string | null {
  const digits = value?.replace(/\D/g, "").replace(/^00/, "") ?? "";
  if (digits.length === 8) {
    return `505${digits}`;
  }
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

/** The order as a message the buyer sends to the store. */
export function orderWhatsAppMessage(order: Order): string {
  const money = (amount: number) => formatProductPrice(amount, order.currency);
  const lines = [
    `Hola ${order.store.name}, acabo de hacer este pedido en Chatel:`,
    "",
    `*Pedido #${order.id.slice(0, 8).toUpperCase()}*`,
    ...order.items.map(
      (item) => `• ${item.quantity} × ${item.name}: ${money(item.lineTotal)}`,
    ),
    "",
    `*Subtotal: ${money(order.subtotal)}*`,
    order.fulfillment === "delivery"
      ? `Entrega a domicilio: ${order.deliveryAddress ?? ""}`
      : "Retiro en la tienda",
    `Contacto: ${order.contactName}, ${order.contactPhone}`,
  ];
  if (order.notes) {
    lines.push(`Notas: ${order.notes}`);
  }
  lines.push("", "¿Me confirman el pedido? ¡Gracias!");
  return lines.join("\n");
}

/**
 * A wa.me link that opens a chat with the store with the order already
 * written, or null when the store has no usable WhatsApp number.
 */
export function orderWhatsAppUrl(order: Order): string | null {
  const number = whatsappNumber(order.store.whatsapp);
  if (!number) {
    return null;
  }
  return `https://wa.me/${number}?text=${encodeURIComponent(orderWhatsAppMessage(order))}`;
}
