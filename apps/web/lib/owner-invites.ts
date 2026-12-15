import { apiRequest } from "@/lib/api";
import type { OpeningHours, PageResult, StoreRecord } from "@/lib/catalog";

/** A sent invitation, with the link its email carries. */
export type SentOwnerInvite = {
  id: string;
  email: string;
  expiresAt: string;
  link: string;
};

export function inviteOwner(input: {
  email: string;
  planId: string;
  paymentReference: string;
}) {
  return apiRequest<SentOwnerInvite>("/api/owner-invites", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export type OwnerInvitationStatus = "PENDING" | "ACCEPTED" | "EXPIRED";

export const invitationStatusLabels: Record<OwnerInvitationStatus, string> = {
  PENDING: "Pendiente",
  ACCEPTED: "Aceptada",
  EXPIRED: "Vencida",
};

export type OwnerInvitation = {
  id: string;
  email: string;
  plan: { id: string; name: string };
  price: number;
  currency: string;
  paymentReference: string;
  status: OwnerInvitationStatus;
  invitedBy: string | null;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
};

/** Every owner invitation, newest first. Admins only. */
export function listOwnerInvites(query: {
  page: number;
  pageSize: number;
  status?: OwnerInvitationStatus;
  q?: string;
}) {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  });
  if (query.status) {
    params.set("status", query.status);
  }
  if (query.q) {
    params.set("q", query.q);
  }
  return apiRequest<PageResult<OwnerInvitation>>(
    `/api/owner-invites?${params}`,
  );
}

/** The link of a pending invitation, to copy. Admins only. */
export function getOwnerInviteLink(id: string) {
  return apiRequest<{ link: string; expiresAt: string }>(
    `/api/owner-invites/${encodeURIComponent(id)}/link`,
  );
}

/** Emails a pending or expired invitation again, with a new 24-hour link. */
export function resendOwnerInvite(id: string) {
  return apiRequest<SentOwnerInvite>(
    `/api/owner-invites/${encodeURIComponent(id)}/resend`,
    { method: "POST" },
  );
}

export function previewOwnerInvite(token: string) {
  return apiRequest<{ email: string; expiresAt: string }>(
    `/api/owner-invites/preview?token=${encodeURIComponent(token)}`,
  );
}

export function acceptOwnerInvite(input: {
  token: string;
  password: string;
  passwordConfirmation: string;
  acceptTerms: boolean;
}) {
  return apiRequest<{ id: string; email: string }>(
    "/api/owner-invites/accept",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export type OwnerStoreInput = {
  name: string;
  description: string;
  categoryId: string;
  logoUrl?: string;
  coverImageUrl?: string;
  address?: string;
  city?: string;
  latitude?: number;
  longitude?: number;
  phone?: string;
  whatsapp?: string;
  email?: string;
  openingHours?: OpeningHours;
};

export function createOwnerStore(input: OwnerStoreInput) {
  return apiRequest<StoreRecord>("/api/stores/onboarding", {
    method: "POST",
    body: JSON.stringify(input),
  });
}
