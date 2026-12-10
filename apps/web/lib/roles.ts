const adminRoles = new Set(["ADMIN", "SUPER_ADMIN"]);

export function isAdminRole(role: string | null | undefined): boolean {
  if (!role) {
    return false;
  }

  return role.split(",").some((part) => adminRoles.has(part.trim()));
}

export function isBusinessOwnerRole(role: string | null | undefined): boolean {
  if (!role) {
    return false;
  }

  return role.split(",").some((part) => part.trim() === "BUSINESS_OWNER");
}

export function canUseDashboard(role: string | null | undefined): boolean {
  return isAdminRole(role) || isBusinessOwnerRole(role);
}

export function homePathForRole(role: string): "/dashboard" | "/" {
  return canUseDashboard(role) ? "/dashboard" : "/";
}
