import { Resend } from "resend";
import { env } from "../../config/env.js";

/**
 * Emails to store owners about their subscription: renewal reminders, the
 * suspension of their stores, and the receipt of a payment. They never
 * throw: each returns whether the message went out.
 */

const dateFormat = new Intl.DateTimeFormat("es-NI", {
  dateStyle: "long",
  timeZone: "America/Managua",
});

export function formatPaidUntil(date: Date): string {
  return dateFormat.format(date);
}

function money(amount: number, currency: string): string {
  const symbol = currency === "USD" ? "US$" : "C$";
  return `${symbol}${amount.toLocaleString("es-NI", { maximumFractionDigits: 2 })}`;
}

function usageLink(): string {
  return `${env.WEB_ORIGIN.replace(/\/$/, "")}/dashboard/usage`;
}

function contactLine(): string {
  return env.SUPPORT_EMAIL
    ? `Si ya pagaste o tenés dudas, respondé a este correo o escribinos a ${env.SUPPORT_EMAIL}.`
    : "Si ya pagaste o tenés dudas, respondé a este correo.";
}

function storeList(storeNames: string[]): string {
  if (storeNames.length === 0) {
    return "tu tienda";
  }
  if (storeNames.length === 1) {
    return storeNames[0] as string;
  }
  return `${storeNames.slice(0, -1).join(", ")} y ${storeNames.at(-1)}`;
}

type Message = { to: string; subject: string; text: string };

async function deliver(kind: string, message: Message): Promise<boolean> {
  if (env.NODE_ENV === "test") {
    return true;
  }
  if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL) {
    console.warn(
      `Subscription email skipped (${kind}): email is not configured.`,
    );
    return false;
  }
  try {
    const resend = new Resend(env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: env.RESEND_FROM_EMAIL,
      ...(env.SUPPORT_EMAIL ? { replyTo: env.SUPPORT_EMAIL } : {}),
      ...message,
    });
    if (error) {
      console.error(`Subscription email failed (${kind}).`);
      return false;
    }
    return true;
  } catch {
    console.error(`Subscription email failed (${kind}).`);
    return false;
  }
}

/** A reminder that the paid time ends soon (7 days, then 1 day before). */
export function sendExpiryReminderEmail(input: {
  to: string;
  daysLeft: number;
  paidUntil: Date;
  storeNames: string[];
  planName: string;
  price: number;
  currency: string;
}): Promise<boolean> {
  const when =
    input.daysLeft <= 0
      ? "hoy"
      : input.daysLeft === 1
        ? "mañana"
        : `en ${input.daysLeft} días`;
  const stores = storeList(input.storeNames);
  return deliver("reminder", {
    to: input.to,
    subject: `Tu plan de Chatel vence ${when}`,
    text: [
      "Hola,",
      "",
      `Tu plan ${input.planName} de Chatel vence ${when}, el ${formatPaidUntil(input.paidUntil)}.`,
      "",
      `Para que ${stores} siga recibiendo pedidos, renová tu plan con una transferencia de ${money(input.price, input.currency)} por mes y envianos el comprobante. Cuando registremos tu pago, la fecha de vencimiento se extiende automáticamente.`,
      "",
      `Si no se renueva, ${input.storeNames.length > 1 ? "tus tiendas se suspenden" : "tu tienda se suspende"} al vencer: nadie podrá ver tus productos ni hacer pedidos. No se borra nada, y todo vuelve a estar visible en cuanto registremos tu pago.`,
      "",
      `Mirá tu plan: ${usageLink()}`,
      "",
      contactLine(),
    ].join("\n"),
  });
}

/**
 * The owner's stores were suspended: because the plan expired, or by an
 * admin, with the reason they gave.
 */
export function sendStoresSuspendedEmail(input: {
  to: string;
  storeNames: string[];
  cause:
    | { kind: "payment"; paidUntil: Date }
    | { kind: "admin"; reason: string };
}): Promise<boolean> {
  const stores = storeList(input.storeNames);
  const plural = input.storeNames.length > 1;
  const lines =
    input.cause.kind === "payment"
      ? [
          `Tu plan de Chatel venció el ${formatPaidUntil(input.cause.paidUntil)} y no registramos la renovación, así que ${plural ? "suspendimos tus tiendas" : "suspendimos tu tienda"} ${stores}.`,
          "",
          "Mientras esté suspendida, nadie puede ver tus productos ni hacer pedidos. Tus productos, imágenes y pedidos se conservan: no se borra nada.",
          "",
          "Para reactivarla, hacé la transferencia de tu plan y envianos el comprobante. En cuanto registremos el pago, vuelve a estar visible.",
        ]
      : [
          `El equipo de Chatel ${plural ? "suspendió tus tiendas" : "suspendió tu tienda"} ${stores}.`,
          "",
          `Motivo: ${input.cause.reason}`,
          "",
          "Mientras esté suspendida, nadie puede ver tus productos ni hacer pedidos. Tus productos, imágenes y pedidos se conservan: no se borra nada.",
        ];
  return deliver("suspended", {
    to: input.to,
    subject: plural
      ? "Tus tiendas en Chatel fueron suspendidas"
      : `${input.storeNames[0] ?? "Tu tienda"} fue suspendida en Chatel`,
    text: ["Hola,", "", ...lines, "", contactLine()].join("\n"),
  });
}

/** A payment was registered: the new end date, and any store reactivated. */
export function sendPaymentReceivedEmail(input: {
  to: string;
  months: number;
  amount: number;
  currency: string;
  paidUntil: Date;
  reactivatedStoreNames: string[];
}): Promise<boolean> {
  const months = input.months === 1 ? "1 mes" : `${input.months} meses`;
  return deliver("payment", {
    to: input.to,
    subject: "Recibimos tu pago de Chatel",
    text: [
      "Hola,",
      "",
      `Registramos tu pago de ${money(input.amount, input.currency)} por ${months}. Tu plan ahora vence el ${formatPaidUntil(input.paidUntil)}.`,
      ...(input.reactivatedStoreNames.length > 0
        ? [
            "",
            `${storeList(input.reactivatedStoreNames)} ${input.reactivatedStoreNames.length > 1 ? "vuelven" : "vuelve"} a estar ${input.reactivatedStoreNames.length > 1 ? "visibles" : "visible"} y a recibir pedidos.`,
          ]
        : []),
      "",
      `Mirá tu plan: ${usageLink()}`,
      "",
      "¡Gracias por vender en Chatel!",
    ].join("\n"),
  });
}
