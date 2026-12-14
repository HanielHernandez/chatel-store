import { env } from "../../config/env.js";

/**
 * Tells a store on WhatsApp that it has a new order, through Meta's
 * WhatsApp Cloud API (one HTTP call, no SDK).
 *
 * A business may only start a conversation with an approved template, so
 * this sends the template named by `WHATSAPP_ORDER_TEMPLATE` with seven
 * body parameters (see "WhatsApp order notifications" in the README):
 *
 *   {{1}} store name, {{2}} order number, {{3}} contact name,
 *   {{4}} contact phone, {{5}} products, {{6}} total, {{7}} delivery
 *
 * Never throws and never waits longer than `WHATSAPP_TIMEOUT_MS`: the
 * order is already saved and must not fail or wait because of WhatsApp.
 */

export type NewOrderWhatsApp = {
  /** The store's WhatsApp number as the owner typed it. */
  to: string;
  storeName: string;
  orderId: string;
  contactName: string;
  contactPhone: string;
  fulfillment: "pickup" | "delivery";
  deliveryAddress: string | null;
  notes: string | null;
  currency: string;
  subtotal: number;
  items: { name: string; quantity: number; lineTotal: number }[];
};

export type WhatsAppResult =
  | { sent: true; messageId: string | null }
  | {
      sent: false;
      reason: "not_configured" | "invalid_number" | "timeout" | "failed";
    };

/** Nicaraguan numbers have 8 digits; the country code is 505. */
const defaultCountryCode = "505";

/**
 * The number in the digits-only international form the API expects, or
 * null when it can't be one. An 8-digit number is taken as Nicaraguan.
 */
export function toWhatsAppNumber(raw: string): string | null {
  const digits = raw.replace(/\D/g, "").replace(/^00/, "");
  if (digits.length === 8) {
    return `${defaultCountryCode}${digits}`;
  }
  if (digits.length >= 10 && digits.length <= 15) {
    return digits;
  }
  return null;
}

/**
 * Template parameters can't hold new lines, tabs or more than four spaces
 * in a row, and must not be empty.
 */
function param(text: string, max = 900): { type: "text"; text: string } {
  const flat = text
    .replace(/[\r\n\t]+/g, " ")
    .replace(/ {2,}/g, " ")
    .trim();
  const clipped = flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
  return { type: "text", text: clipped || "-" };
}

/** The order's first 8 characters, as the store sees it on its board. */
export function shortOrderNumber(orderId: string): string {
  return orderId.slice(0, 8).toUpperCase();
}

/** The body parameters, in template order. Exported for tests. */
export function templateParameters(order: NewOrderWhatsApp) {
  const money = (amount: number) => `${order.currency} ${amount.toFixed(2)}`;
  const products = order.items
    .map((item) => `${item.quantity} × ${item.name} (${money(item.lineTotal)})`)
    .join("; ");
  const delivery =
    order.fulfillment === "delivery"
      ? `Entrega a domicilio: ${order.deliveryAddress ?? ""}`
      : "Retiro en la tienda";
  const withNotes = order.notes
    ? `${delivery}. Notas: ${order.notes}`
    : delivery;
  return [
    param(order.storeName, 150),
    param(shortOrderNumber(order.orderId), 20),
    param(order.contactName, 120),
    param(order.contactPhone, 40),
    param(products),
    param(money(order.subtotal), 40),
    param(withNotes, 600),
  ];
}

/** Whether the Cloud API secrets are set, so a notice can be sent at all. */
export function isWhatsAppCloudConfigured(): boolean {
  // Staging uses fake stores, but never risk a message to a real number.
  if (env.APP_ENV === "staging") return false;
  return Boolean(env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID);
}

export async function sendNewOrderWhatsApp(
  order: NewOrderWhatsApp,
): Promise<WhatsAppResult> {
  if (env.NODE_ENV === "test") {
    return { sent: true, messageId: null };
  }
  if (!isWhatsAppCloudConfigured()) {
    console.warn("Order WhatsApp skipped: WhatsApp is not configured.");
    return { sent: false, reason: "not_configured" };
  }
  const to = toWhatsAppNumber(order.to);
  if (!to) {
    console.warn(
      `Order WhatsApp skipped for order ${order.orderId}: the store's number is not valid.`,
    );
    return { sent: false, reason: "invalid_number" };
  }

  const url = `https://graph.facebook.com/${env.WHATSAPP_API_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "template",
        template: {
          name: env.WHATSAPP_ORDER_TEMPLATE,
          language: { code: env.WHATSAPP_TEMPLATE_LANGUAGE },
          components: [{ type: "body", parameters: templateParameters(order) }],
        },
      }),
      signal: AbortSignal.timeout(env.WHATSAPP_TIMEOUT_MS),
    });
    if (!response.ok) {
      // Meta's error code and message help; the body never has secrets.
      const detail = await response.text().catch(() => "");
      console.error(
        `Order WhatsApp failed for order ${order.orderId}: HTTP ${response.status} ${detail.slice(0, 500)}`,
      );
      return { sent: false, reason: "failed" };
    }
    const body = (await response.json().catch(() => null)) as {
      messages?: { id?: string }[];
    } | null;
    return { sent: true, messageId: body?.messages?.[0]?.id ?? null };
  } catch (error) {
    const timedOut =
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    console.error(
      `Order WhatsApp ${timedOut ? "timed out" : "failed"} for order ${order.orderId}.`,
    );
    return { sent: false, reason: timedOut ? "timeout" : "failed" };
  }
}
