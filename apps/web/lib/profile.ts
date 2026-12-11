import { apiRequest } from "@/lib/api";

export type Profile = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  address: string | null;
  image: string | null;
  role: string | null;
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
