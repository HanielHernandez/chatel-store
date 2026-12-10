import { Resend } from "resend";
import { env } from "../../config/env.js";
import { ApiError } from "../../http/errors.js";

export async function sendStoreAccountEmail(input: {
  to: string;
  storeName: string;
  password: string;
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

  const resend = new Resend(env.RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: env.RESEND_FROM_EMAIL,
    to: input.to,
    subject: `Tu cuenta de ${input.storeName} en Chatel`,
    text: [
      `La tienda ${input.storeName} ya está creada en Chatel.`,
      "",
      `Correo: ${input.to}`,
      `Contraseña: ${input.password}`,
      "",
      "Ingresá con ese correo y esa contraseña. Podés cambiarla cuando quieras.",
    ].join("\n"),
  });

  if (error) {
    throw new ApiError(
      502,
      "EMAIL_FAILED",
      "No se pudo enviar la contraseña de la cuenta.",
    );
  }
}
