import { apiUrl } from "@/lib/api";

/**
 * The signed request an assistant started, from this page's address. Null
 * on a normal visit. The API checks the signature.
 */
export function oauthQuery(): string | null {
  const search = window.location.search.slice(1);
  return new URLSearchParams(search).has("sig") ? search : null;
}

/** Sends a step of the sign-in and returns where the browser goes next. */
async function nextStep(
  path: string,
  body: Record<string, unknown>,
  failure: string,
): Promise<string> {
  const response = await fetch(`${apiUrl}/api/auth${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => null)) as {
    url?: unknown;
  } | null;
  if (!response.ok || typeof payload?.url !== "string") {
    throw new Error(failure);
  }
  return payload.url;
}

export function signInForAssistant(
  email: string,
  password: string,
  query: string,
): Promise<string> {
  return nextStep(
    "/sign-in/email",
    { email, password, oauth_query: query },
    "Correo o contraseña incorrectos.",
  );
}

export function answerConsent(accept: boolean): Promise<string> {
  return nextStep(
    "/oauth2/consent",
    { accept, oauth_query: oauthQuery() },
    "No se pudo continuar. Volvé a conectar desde tu asistente.",
  );
}

export async function getOAuthClientName(
  clientId: string,
): Promise<string | null> {
  const response = await fetch(
    `${apiUrl}/api/auth/oauth2/public-client?client_id=${encodeURIComponent(clientId)}`,
    { credentials: "include" },
  ).catch(() => null);
  if (!response?.ok) {
    return null;
  }
  const client = (await response.json()) as { client_name?: unknown };
  return typeof client.client_name === "string" ? client.client_name : null;
}
