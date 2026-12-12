import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import { ApiError } from "../http/errors.js";
import { auth } from "./auth.js";

export type AuthUser = {
  id: string;
  role: string | null;
};

export async function requireUser(c: Context): Promise<AuthUser> {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });

  if (!session) {
    throw new ApiError(401, "UNAUTHORIZED", "Sign in is required.");
  }

  const account = session.user as {
    id: string;
    role?: string | null;
    banned?: boolean | null;
  };

  if (account.banned) {
    throw new ApiError(403, "FORBIDDEN", "This account cannot make changes.");
  }

  return {
    id: account.id,
    role: account.role ?? null,
  };
}

/** The signed-in user on a route anyone may call, or null. */
export async function optionalUser(c: Context): Promise<AuthUser | null> {
  try {
    return await requireUser(c);
  } catch (error) {
    if (error instanceof ApiError) {
      return null;
    }
    throw error;
  }
}

export const authenticate = createMiddleware<{
  Variables: { actor: AuthUser };
}>(async (c, next) => {
  c.set("actor", await requireUser(c));
  await next();
});
