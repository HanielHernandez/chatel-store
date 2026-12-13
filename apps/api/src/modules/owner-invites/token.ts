import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../../config/env.js";
import { ApiError } from "../../http/errors.js";

export const inviteLifetimeMs = 24 * 60 * 60 * 1000;

type InvitePayload = {
  email: string;
  exp: number;
  /** The owner_invitation row; links sent before it existed have none. */
  inv?: string;
};

function sign(payload: string): string {
  return createHmac("sha256", env.BETTER_AUTH_SECRET)
    .update(payload)
    .digest("base64url");
}

function signaturesMatch(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);
  if (leftBytes.length !== rightBytes.length) {
    return false;
  }

  return timingSafeEqual(leftBytes, rightBytes);
}

export function createOwnerInviteToken(
  email: string,
  now = Date.now(),
  invitationId?: string,
): { token: string; expiresAt: string } {
  const exp = now + inviteLifetimeMs;
  const payload = Buffer.from(
    JSON.stringify({
      email: email.trim().toLowerCase(),
      exp,
      ...(invitationId && { inv: invitationId }),
    } satisfies InvitePayload),
  ).toString("base64url");

  return {
    token: `${payload}.${sign(payload)}`,
    expiresAt: new Date(exp).toISOString(),
  };
}

export function readOwnerInviteToken(
  token: string,
  now = Date.now(),
): { email: string; expiresAt: string; invitationId: string | null } {
  const separator = token.lastIndexOf(".");
  const payload = separator === -1 ? "" : token.slice(0, separator);
  const signature = separator === -1 ? "" : token.slice(separator + 1);

  if (!payload || !signature || !signaturesMatch(signature, sign(payload))) {
    throw new ApiError(
      400,
      "INVITE_INVALID",
      "El enlace de invitación no es válido.",
    );
  }

  let parsed: InvitePayload;
  try {
    parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as InvitePayload;
  } catch {
    throw new ApiError(
      400,
      "INVITE_INVALID",
      "El enlace de invitación no es válido.",
    );
  }

  if (
    typeof parsed.email !== "string" ||
    !parsed.email.includes("@") ||
    typeof parsed.exp !== "number" ||
    (parsed.inv !== undefined && typeof parsed.inv !== "string")
  ) {
    throw new ApiError(
      400,
      "INVITE_INVALID",
      "El enlace de invitación no es válido.",
    );
  }

  if (parsed.exp <= now) {
    throw new ApiError(
      400,
      "INVITE_EXPIRED",
      "La invitación venció. Pedí un enlace nuevo.",
    );
  }

  return {
    email: parsed.email,
    expiresAt: new Date(parsed.exp).toISOString(),
    invitationId: parsed.inv ?? null,
  };
}
