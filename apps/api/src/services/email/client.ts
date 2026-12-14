import { type CreateEmailOptions, Resend } from "resend";
import { env } from "../../config/env.js";

type Recipients = string | string[] | undefined;

function list(recipients: Recipients): string[] {
  if (!recipients) return [];
  return Array.isArray(recipients) ? recipients : [recipients];
}

/**
 * With EMAIL_REDIRECT_TO set (always in staging), sends the message to that
 * address only, with no cc or bcc, and names the original recipients in the
 * subject. Without it, returns the message unchanged.
 */
export function redirectEmail<T extends CreateEmailOptions>(
  message: T,
  redirectTo: string | undefined = env.EMAIL_REDIRECT_TO,
): T {
  if (!redirectTo) return message;
  const original = [
    ...list(message.to),
    ...list(message.cc),
    ...list(message.bcc),
  ];
  const label = env.APP_ENV === "production" ? "REDIRIGIDO" : env.APP_ENV;
  return {
    ...message,
    to: redirectTo,
    cc: undefined,
    bcc: undefined,
    subject: `[${label.toUpperCase()} → ${original.join(", ")}] ${message.subject}`,
  };
}

/**
 * The Resend client every email goes through, so EMAIL_REDIRECT_TO applies
 * to all of them. Callers check RESEND_API_KEY first.
 */
export function createResend() {
  const resend = new Resend(env.RESEND_API_KEY);
  return {
    emails: {
      send: (message: CreateEmailOptions) =>
        resend.emails.send(redirectEmail(message)),
    },
  };
}
