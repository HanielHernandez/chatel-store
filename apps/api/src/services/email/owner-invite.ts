import { env } from "../../config/env.js";
import { ApiError } from "../../http/errors.js";
import { createResend } from "./client.js";

export async function sendOwnerInviteEmail(input: {
  to: string;
  link: string;
}): Promise<void> {
  if (env.NODE_ENV === "test") {
    return;
  }

  if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL) {
    throw new ApiError(
      503,
      "EMAIL_NOT_CONFIGURED",
      "El envío de correo no está configurado.",
    );
  }

  const resend = createResend();
  const { error } = await resend.emails.send({
    from: env.RESEND_FROM_EMAIL,
    to: input.to,
    subject: "Invitación para crear tu tienda en Chatel",
    text: [
      "Te invitamos a crear tu cuenta y tu tienda en Chatel.",
      "",
      "Abrí este enlace para empezar. Vence en 24 horas:",
      input.link,
    ].join("\n"),
  });

  if (error) {
    throw new ApiError(502, "EMAIL_FAILED", "No se pudo enviar la invitación.");
  }
}
