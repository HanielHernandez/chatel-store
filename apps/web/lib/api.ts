export const apiUrl =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export class ApiRequestError extends Error {
  readonly status: number;
  /** The API's error code, such as "RATE_LIMITED", when it sent one. */
  readonly code: string | null;
  /** The API's own message. Some endpoints write it for the user in Spanish. */
  readonly serverMessage: string | null;
  readonly details: unknown;

  constructor(
    status: number,
    message: string,
    options: {
      code?: string | null;
      serverMessage?: string | null;
      details?: unknown;
    } = {},
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = options.code ?? null;
    this.serverMessage = options.serverMessage ?? null;
    this.details = options.details;
  }
}

function readErrorBody(payload: unknown): {
  code: string | null;
  serverMessage: string | null;
  details: unknown;
} {
  const error =
    payload && typeof payload === "object" && "error" in payload
      ? (
          payload as {
            error?: { code?: unknown; message?: unknown; details?: unknown };
          }
        ).error
      : undefined;
  return {
    code: typeof error?.code === "string" ? error.code : null,
    serverMessage: typeof error?.message === "string" ? error.message : null,
    details: error?.details,
  };
}

function readErrorMessage(payload: unknown): string {
  if (!payload || typeof payload !== "object" || !("error" in payload)) {
    return "No se pudo completar la solicitud.";
  }

  const error = (payload as { error?: { code?: unknown; message?: unknown } })
    .error;
  const code = error && typeof error.code === "string" ? error.code : "";

  // These messages are written for the user in Spanish by the API.
  if (
    (code === "PLAN_LIMIT_REACHED" || code === "INVITE_USED") &&
    typeof error?.message === "string"
  ) {
    return error.message;
  }

  if (code === "UNAUTHORIZED") {
    return "Tenés que iniciar sesión.";
  }
  if (code === "FORBIDDEN") {
    return "No tenés permiso para esta acción.";
  }
  if (code === "CONFLICT") {
    return "Ya existe un registro con esos datos.";
  }
  if (code === "EMAIL_NOT_CONFIGURED") {
    return "El envío de correo no está configurado.";
  }
  if (code === "EMAIL_FAILED") {
    return "No se pudo enviar la contraseña de la cuenta.";
  }
  if (code === "VALIDATION_ERROR") {
    return "Revisá los datos. Hay campos inválidos.";
  }
  if (code === "NOT_FOUND") {
    return "No se encontró el recurso.";
  }
  if (code === "FILE_TOO_LARGE") {
    return "La imagen puede pesar hasta 5 MB.";
  }
  if (code === "UNSUPPORTED_IMAGE") {
    return "La imagen debe ser JPG, PNG o WebP.";
  }
  if (code === "STORAGE_NOT_CONFIGURED") {
    return "El almacenamiento de imágenes no está configurado.";
  }
  if (code === "STORAGE_FAILED") {
    return "No se pudo guardar la imagen.";
  }
  if (code === "INVITE_INVALID") {
    return "El enlace de invitación no es válido.";
  }
  if (code === "INVITE_EXPIRED") {
    return "La invitación venció. Pedí un enlace nuevo.";
  }

  return "No se pudo completar la solicitud.";
}

export async function apiRequest<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const headers = new Headers(init?.headers);
  if (
    init?.body &&
    !(init.body instanceof FormData) &&
    !headers.has("content-type")
  ) {
    headers.set("content-type", "application/json");
  }

  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    credentials: "include",
    cache: "no-store",
    headers,
  });
  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiRequestError(
      response.status,
      readErrorMessage(payload),
      readErrorBody(payload),
    );
  }

  if (!payload || typeof payload !== "object" || !("data" in payload)) {
    throw new Error("Respuesta inesperada del servidor.");
  }

  return (payload as { data: T }).data;
}

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  image?: string | null;
};

function readUser(payload: unknown): SessionUser | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const record = payload as Record<string, unknown>;
  const source =
    record.user && typeof record.user === "object"
      ? (record.user as Record<string, unknown>)
      : record;
  const { id, name, email, role, image } = source;

  if (
    typeof id !== "string" ||
    typeof name !== "string" ||
    typeof email !== "string" ||
    name.trim().length === 0
  ) {
    return null;
  }

  return {
    id,
    name,
    email,
    role: typeof role === "string" ? role : "",
    image: typeof image === "string" ? image : null,
  };
}

export async function signIn(
  email: string,
  password: string,
): Promise<SessionUser> {
  const response = await fetch(`${apiUrl}/api/auth/sign-in/email`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

  if (!response.ok) {
    throw new Error("Correo o contraseña incorrectos.");
  }

  const user = readUser(await response.json());
  if (!user) {
    throw new Error("No se pudo iniciar sesión.");
  }

  return user;
}

function readAuthErrorCode(payload: unknown): string | null {
  if (payload && typeof payload === "object" && "code" in payload) {
    const { code } = payload as { code: unknown };
    return typeof code === "string" ? code : null;
  }
  return null;
}

/** Creates a customer account. The API decides the role; the client cannot. */
export async function signUp(input: {
  name: string;
  email: string;
  password: string;
  /** The required terms checkbox. The API refuses the sign-up without it. */
  acceptTerms: boolean;
}): Promise<SessionUser> {
  const response = await fetch(`${apiUrl}/api/auth/sign-up/email`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const code = readAuthErrorCode(payload);
    if (code?.startsWith("USER_ALREADY_EXISTS")) {
      throw new Error(
        "Ya hay una cuenta con ese correo. Ingresá o recuperá tu contraseña.",
      );
    }
    if (code === "TERMS_NOT_ACCEPTED") {
      throw new Error(
        "Para crear tu cuenta, aceptá los Términos y condiciones y la Política de privacidad.",
      );
    }
    if (code === "INVALID_EMAIL") {
      throw new Error("El correo no es válido.");
    }
    if (code === "PASSWORD_TOO_SHORT") {
      throw new Error("La contraseña debe tener al menos 8 caracteres.");
    }
    if (code === "PASSWORD_TOO_LONG") {
      throw new Error("La contraseña es demasiado larga.");
    }
    throw new Error("No se pudo crear la cuenta.");
  }

  const user = readUser(payload);
  if (!user) {
    throw new Error("No se pudo crear la cuenta.");
  }
  return user;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  try {
    const response = await fetch(`${apiUrl}/api/auth/get-session`, {
      credentials: "include",
      cache: "no-store",
    });
    if (!response.ok) {
      return null;
    }
    return readUser(await response.json());
  } catch {
    return null;
  }
}

export async function requestPasswordReset(email: string): Promise<void> {
  const response = await fetch(`${apiUrl}/api/auth/request-password-reset`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email,
      redirectTo: `${window.location.origin}/reset-password`,
    }),
  });

  if (!response.ok) {
    throw new Error("No se pudo enviar el enlace. Intentá de nuevo.");
  }
}

export async function resetPassword(
  token: string,
  newPassword: string,
): Promise<void> {
  const response = await fetch(`${apiUrl}/api/auth/reset-password`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token, newPassword }),
  });

  if (response.ok) {
    return;
  }

  const code = readAuthErrorCode(await response.json().catch(() => null));

  if (code === "INVALID_TOKEN") {
    throw new Error("El enlace no es válido o ya venció. Pedí uno nuevo.");
  }
  if (code === "PASSWORD_TOO_SHORT") {
    throw new Error("La contraseña debe tener al menos 8 caracteres.");
  }
  if (code === "PASSWORD_TOO_LONG") {
    throw new Error("La contraseña es demasiado larga.");
  }
  throw new Error("No se pudo cambiar la contraseña.");
}

export async function signOut(): Promise<void> {
  const response = await fetch(`${apiUrl}/api/auth/sign-out`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
  });

  if (!response.ok) {
    throw new Error("No se pudo cerrar la sesión.");
  }
}
