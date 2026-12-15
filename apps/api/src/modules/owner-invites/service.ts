import { randomUUID } from "node:crypto";
import { auth } from "../../auth/auth.js";
import { isAdminRole, ROLES } from "../../auth/roles.js";
import type { AuthUser } from "../../auth/session.js";
import { env } from "../../config/env.js";
import { ApiError } from "../../http/errors.js";
import type { Page } from "../../http/list-query.js";
import { sendOwnerInviteEmail } from "../../services/email/owner-invite.js";
import { findDefaultPlan, findPlan } from "../plans/repository.js";
import { currentPrice } from "../plans/service.js";
import { findUserByEmail } from "../stores/repository.js";
import {
  acceptInvitation,
  deleteInvitation,
  findInvitation,
  type InvitationListRow,
  type InvitationRow,
  insertInvitation,
  listInvitations,
  setInvitationExpiry,
} from "./repository.js";
import type {
  CreateOwnerInviteInput,
  ListOwnerInvitesQuery,
  OwnerInvitationResponse,
} from "./schemas.js";
import {
  createOwnerInviteToken,
  inviteLifetimeMs,
  readOwnerInviteToken,
} from "./token.js";

function accountName(email: string): string {
  const name = email.split("@")[0]?.trim();
  return name && name.length > 0 ? name : "Dueño";
}

function requireAdmin(actor: AuthUser, message: string): void {
  if (!isAdminRole(actor.role)) {
    throw new ApiError(403, "FORBIDDEN", message);
  }
}

function onboardingLink(token: string): string {
  return `${env.WEB_ORIGIN}/onboarding?token=${encodeURIComponent(token)}`;
}

export type OwnerInviteResult = {
  id: string;
  email: string;
  expiresAt: string;
  /** The onboarding link the email carries, for the admin to copy. */
  link: string;
};

/**
 * Invites a future owner by email, with the plan they paid for by bank
 * transfer and the transfer's receipt number. The invitation is saved, so
 * admins can see it, and its price is the plan's price today.
 */
export async function inviteOwner(
  actor: AuthUser,
  input: CreateOwnerInviteInput,
): Promise<OwnerInviteResult> {
  requireAdmin(actor, "You cannot invite an owner.");

  const normalized = input.email.trim().toLowerCase();
  if (await findUserByEmail(normalized)) {
    throw new ApiError(409, "CONFLICT", "Ya existe una cuenta con ese correo.");
  }

  const plan = await findPlan(input.planId);
  if (!plan?.active) {
    throw new ApiError(400, "VALIDATION_ERROR", "Elegí un plan válido.", {
      formErrors: [],
      fieldErrors: { planId: ["Elegí un plan válido."] },
    });
  }

  const id = randomUUID();
  const invite = createOwnerInviteToken(normalized, Date.now(), id);
  await insertInvitation({
    id,
    email: normalized,
    planId: plan.id,
    price: currentPrice(plan),
    currency: plan.currency,
    paymentReference: input.paymentReference.trim(),
    invitedByUserId: actor.id,
    expiresAt: new Date(invite.expiresAt),
  });

  const link = onboardingLink(invite.token);
  try {
    await sendOwnerInviteEmail({ to: normalized, link });
  } catch (error) {
    // Not sent: don't list it as pending.
    await deleteInvitation(id).catch(() => undefined);
    throw error;
  }

  return { id, email: normalized, expiresAt: invite.expiresAt, link };
}

async function requirePendingInvitation(id: string): Promise<InvitationRow> {
  const invitation = await findInvitation(id);
  if (!invitation) {
    throw new ApiError(404, "NOT_FOUND", "La invitación no existe.");
  }
  if (invitation.status === "ACCEPTED") {
    throw new ApiError(409, "INVITE_USED", "Esta invitación ya se aceptó.");
  }
  return invitation;
}

/**
 * The link of a pending invitation, for an admin to copy and share by
 * another channel. Tokens are signed, not stored, so it is signed again
 * from the saved expiry: the same link the email carried.
 */
export async function getOwnerInviteLink(
  actor: AuthUser,
  id: string,
): Promise<{ link: string; expiresAt: string }> {
  requireAdmin(actor, "You cannot see owner invitations.");
  const invitation = await requirePendingInvitation(id);
  if (invitation.expiresAt.getTime() <= Date.now()) {
    throw new ApiError(
      409,
      "INVITE_EXPIRED",
      "La invitación venció. Reenviala para generar un enlace nuevo.",
    );
  }
  const invite = createOwnerInviteToken(
    invitation.email,
    invitation.expiresAt.getTime() - inviteLifetimeMs,
    invitation.id,
  );
  return { link: onboardingLink(invite.token), expiresAt: invite.expiresAt };
}

/**
 * Sends a pending or expired invitation again with a new link, valid 24
 * hours from now. The plan, price and receipt stay as they were.
 */
export async function resendOwnerInvite(
  actor: AuthUser,
  id: string,
): Promise<OwnerInviteResult> {
  requireAdmin(actor, "You cannot invite an owner.");
  const invitation = await requirePendingInvitation(id);
  if (await findUserByEmail(invitation.email)) {
    throw new ApiError(409, "CONFLICT", "Ya existe una cuenta con ese correo.");
  }

  const invite = createOwnerInviteToken(invitation.email, Date.now(), id);
  const link = onboardingLink(invite.token);
  await setInvitationExpiry(id, new Date(invite.expiresAt));
  try {
    await sendOwnerInviteEmail({ to: invitation.email, link });
  } catch (error) {
    // Not sent: keep the expiry it had.
    await setInvitationExpiry(id, invitation.expiresAt).catch(() => undefined);
    throw error;
  }

  return {
    id,
    email: invitation.email,
    expiresAt: invite.expiresAt,
    link,
  };
}

function toInvitationResponse(row: InvitationListRow): OwnerInvitationResponse {
  return {
    id: row.id,
    email: row.email,
    plan: { id: row.planId, name: row.planName },
    price: row.price,
    currency: row.currency,
    paymentReference: row.paymentReference,
    status:
      row.status === "PENDING" && row.expiresAt.getTime() <= Date.now()
        ? "EXPIRED"
        : row.status,
    invitedBy: row.invitedByEmail,
    expiresAt: row.expiresAt.toISOString(),
    acceptedAt: row.acceptedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Every owner invitation, newest first; admins only. */
export async function listOwnerInvites(
  actor: AuthUser,
  query: ListOwnerInvitesQuery,
): Promise<Page<OwnerInvitationResponse>> {
  requireAdmin(actor, "You cannot list owner invitations.");
  const { items, total } = await listInvitations(query);
  return {
    items: items.map(toInvitationResponse),
    page: query.page,
    pageSize: query.pageSize,
    total,
  };
}

export async function previewOwnerInvite(token: string): Promise<{
  email: string;
  expiresAt: string;
}> {
  const invite = readOwnerInviteToken(token);
  await requireUnusedInvitation(invite.invitationId);
  return { email: invite.email, expiresAt: invite.expiresAt };
}

async function requireUnusedInvitation(id: string | null): Promise<void> {
  if (!id) {
    return;
  }
  const invitation = await findInvitation(id);
  if (!invitation) {
    throw new ApiError(
      400,
      "INVITE_INVALID",
      "El enlace de invitación no es válido.",
    );
  }
  if (invitation.status === "ACCEPTED") {
    throw new ApiError(
      409,
      "INVITE_USED",
      "Esta invitación ya se usó. Iniciá sesión con tu correo.",
    );
  }
}

export async function acceptOwnerInvite(input: {
  token: string;
  password: string;
}): Promise<{ id: string; email: string }> {
  const invite = readOwnerInviteToken(input.token);
  if (await findUserByEmail(invite.email)) {
    throw new ApiError(409, "CONFLICT", "Ya existe una cuenta con ese correo.");
  }
  await requireUnusedInvitation(invite.invitationId);

  let userId: string;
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
      // The onboarding form requires the terms checkbox to get here.
      termsAcceptedAt: new Date(),
    });
    userId = created.user.id;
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

  // A link from before invitations were saved: the default plan today.
  const fallback = invite.invitationId ? null : await findDefaultPlan();
  await acceptInvitation({
    invitationId: invite.invitationId,
    userId,
    fallback: fallback
      ? {
          planId: fallback.id,
          price: currentPrice(fallback),
          currency: fallback.currency,
        }
      : null,
  });

  return { id: userId, email: invite.email };
}
