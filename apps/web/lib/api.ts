const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: string;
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
  const { id, name, email, role } = source;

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
