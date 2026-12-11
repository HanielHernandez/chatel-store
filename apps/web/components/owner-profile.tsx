"use client";

import { MyProfile } from "@/components/my-profile";
import { isAdminRole, isBusinessOwnerRole } from "@/lib/roles";
import { useSessionStore } from "@/lib/session";

function roleLabel(role: string): string {
  if (isAdminRole(role)) {
    return role.includes("SUPER_ADMIN")
      ? "Super administrador"
      : "Administrador";
  }
  if (isBusinessOwnerRole(role)) {
    return "Dueño";
  }
  return "Cliente";
}

export function OwnerProfile() {
  const user = useSessionStore((state) => state.user);
  return <MyProfile roleLabel={user ? roleLabel(user.role) : undefined} />;
}
