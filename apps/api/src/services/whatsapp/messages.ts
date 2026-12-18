import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../../config/env.js";

/**
 * Free-form WhatsApp messages through Meta's Cloud API, for the sales
 * assistant and the owner's replies. Only allowed inside the customer
 * service window: 24 hours after the customer's last message. Outside it
 * Meta rejects them (error 131047) and only templates can be sent.
 */

/** WhatsApp's customer service window. */
export const serviceWindowMs = 24 * 60 * 60 * 1000;

/** Whether a free-form message can still be sent to this customer. */
export function insideServiceWindow(
  lastCustomerMessageAt: Date | null,
  now = new Date(),
): boolean {
  return (
    lastCustomerMessageAt !== null &&
    now.getTime() - lastCustomerMessageAt.getTime() < serviceWindowMs
  );
}

/** Whether replies can be sent at all (a token for the Cloud API). */
export function canSendWhatsApp(): boolean {
  return Boolean(env.WHATSAPP_ACCESS_TOKEN);
}

/** WhatsApp text messages hold at most 4096 characters. */
const maxTextLength = 4096;

export type SendResult =
  | { sent: true; messageId: string | null }
  | { sent: false; reason: "not_configured" | "failed"; detail?: string };

/** Sends a text message from `phoneNumberId` to the customer `to` (digits). */
export async function sendWhatsAppText(
  phoneNumberId: string,
  to: string,
  text: string,
): Promise<SendResult> {
  if (env.NODE_ENV === "test") {
    return { sent: true, messageId: null };
  }
  if (!env.WHATSAPP_ACCESS_TOKEN) {
    return { sent: false, reason: "not_configured" };
  }
  const body =
    text.length > maxTextLength ? `${text.slice(0, maxTextLength - 1)}…` : text;
  const url = `https://graph.facebook.com/${env.WHATSAPP_API_VERSION}/${phoneNumberId}/messages`;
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
        type: "text",
        text: { preview_url: true, body },
      }),
      signal: AbortSignal.timeout(env.WHATSAPP_TIMEOUT_MS),
    });
    if (!response.ok) {
      // Meta's error code and message; the body never has secrets.
      const detail = (await response.text().catch(() => "")).slice(0, 500);
      console.error(`WhatsApp text failed: HTTP ${response.status} ${detail}`);
      return { sent: false, reason: "failed", detail };
    }
    const result = (await response.json().catch(() => null)) as {
      messages?: { id?: string }[];
    } | null;
    return { sent: true, messageId: result?.messages?.[0]?.id ?? null };
  } catch (error) {
    const name = error instanceof Error ? error.name : "Error";
    console.error(`WhatsApp text failed: ${name}.`);
    return { sent: false, reason: "failed" };
  }
}

/**
 * Whether `signature` (the `X-Hub-Signature-256` header, "sha256=<hex>") is
 * Meta's HMAC-SHA256 of the raw request body with the app secret.
 */
export function validWebhookSignature(
  rawBody: string,
  signature: string | undefined,
  appSecret: string,
): boolean {
  if (!signature?.startsWith("sha256=")) {
    return false;
  }
  const expected = createHmac("sha256", appSecret)
    .update(rawBody, "utf8")
    .digest();
  const given = Buffer.from(signature.slice("sha256=".length), "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
