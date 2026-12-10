import { auth } from "../../auth/auth.js";
import { isAdminRole, ROLES } from "../../auth/roles.js";
import type { AuthUser } from "../../auth/session.js";
import { env } from "../../config/env.js";
import { ApiError } from "../../http/errors.js";
import { sendOwnerInviteEmail } from "../../services/email/owner-invite.js";
import { findUserByEmail } from "../stores/repository.js";
import { createOwnerInviteToken, readOwnerInviteToken } from "./token.js";

function accountName(email: string): string {
  const name = email.split("@")[0]?.trim();
  return name && name.length > 0 ? name : "Dueño";
}

export async function inviteOwner(
  actor: AuthUser,
  email: string,
): Promise<{ email: string; expiresAt: string }> {
  if (!isAdminRole(actor.role)) {
    throw new ApiError(403, "FORBIDDEN", "You cannot invite an owner.");
  }

  const normalized = email.trim().toLowerCase();
  if (await findUserByEmail(normalized)) {
    throw new ApiError(409, "CONFLICT", "Ya existe una cuenta con ese correo.");
  }

  const invite = createOwnerInviteToken(normalized);
  const link = `${env.WEB_ORIGIN}/onboarding?token=${encodeURIComponent(invite.token)}`;
  await sendOwnerInviteEmail({ to: normalized, link });

  return { email: normalized, expiresAt: invite.expiresAt };
}

export function previewOwnerInvite(token: string): {
  email: string;
  expiresAt: string;
} {
  return readOwnerInviteToken(token);
}

export async function acceptOwnerInvite(input: {
  token: string;
  password: string;
}): Promise<{ id: string; email: string }> {
  const invite = readOwnerInviteToken(input.token);
  if (await findUserByEmail(invite.email)) {
    throw new ApiError(409, "CONFLICT", "Ya existe una cuenta con ese correo.");
  }

  try {
    const created = await auth.api.createUser({
      body: {
        email: invite.email,
        password: input.password,
        name: accountName(invite.email),
        role: ROLES.BUSINESS_OWNER,
      },
    });
    const context = await auth.$context;
    await context.internalAdapter.updateUser(created.user.id, {
      emailVerified: true,
    });

    return { id: created.user.id, email: invite.email };
  } catch (error) {
    if (await findUserByEmail(invite.email)) {
      throw new ApiError(
        409,
        "CONFLICT",
        "Ya existe una cuenta con ese correo.",
      );
    }
    throw error;
  }
}
