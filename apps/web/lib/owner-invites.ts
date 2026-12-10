import { apiRequest } from "@/lib/api";
import type { StoreRecord } from "@/lib/catalog";

export function inviteOwner(email: string) {
  return apiRequest<{ email: string; expiresAt: string }>(
    "/api/owner-invites",
    {
      method: "POST",
      body: JSON.stringify({ email }),
    },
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
  latitude?: number;
  longitude?: number;
  phone?: string;
  email?: string;
};

export function createOwnerStore(input: OwnerStoreInput) {
  return apiRequest<StoreRecord>("/api/stores/onboarding", {
    method: "POST",
    body: JSON.stringify(input),
  });
}
