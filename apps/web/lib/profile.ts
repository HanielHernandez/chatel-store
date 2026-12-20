import { apiRequest } from "@/lib/api";

export type Profile = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  address: string | null;
  image: string | null;
  role: string | null;
  /** When the owner finished or skipped the dashboard walkthrough. */
  ownerTourSeenAt: string | null;
  /** When the buyer finished or skipped the marketplace walkthrough. */
  customerTourSeenAt: string | null;
};

export type ProfileChanges = {
  name: string;
  phone: string | null;
  address: string | null;
  /** Omit to keep the picture; null removes it. */
  image?: string | null;
};

export function getProfile() {
  return apiRequest<Profile>("/api/me");
}

export function updateProfile(changes: ProfileChanges) {
  return apiRequest<Profile>("/api/me", {
    method: "PATCH",
    body: JSON.stringify(changes),
  });
}
