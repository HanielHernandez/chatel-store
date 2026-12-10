import { Resend } from "resend";
import { env } from "../../config/env.js";

/**
 * Sends the password reset link. Never throws: the reset request must answer
 * the same way whether or not the account exists, so a failure here is logged
 * (without the address or the link) instead of reaching the client.
 */
export async function sendPasswordResetEmail(input: {
  to: string;
  link: string;
}): Promise<void> {
  if (env.NODE_ENV === "test") {
    return;
  }

  if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL) {
    console.error("Password reset email not sent: email is not configured.");
    return;
  }

  try {
    const resend = new Resend(env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: env.RESEND_FROM_EMAIL,
      to: input.to,
      subject: "Restablecé tu contraseña de Chatel",
      text: [
        "Recibimos una solicitud para restablecer la contraseña de tu cuenta en Chatel.",
        "",
        "Abrí este enlace para elegir una contraseña nueva. Vence en 1 hora:",
        input.link,
        "",
        "Si no pediste este cambio, ignorá este correo. Tu contraseña no cambia.",
      ].join("\n"),
    });

    if (error) {
      console.error(`Password reset email failed: ${error.name}`);
    }
  } catch (caught) {
    console.error(
      `Password reset email failed: ${caught instanceof Error ? caught.name : "unknown error"}`,
    );
  }
}
