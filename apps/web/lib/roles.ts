const adminRoles = new Set(["ADMIN", "SUPER_ADMIN"]);

export function isAdminRole(role: string | null | undefined): boolean {
  if (!role) {
    return false;
  }

  return role.split(",").some((part) => adminRoles.has(part.trim()));
}

export function homePathForRole(role: string): "/dashboard" | "/" {
  return isAdminRole(role) ? "/dashboard" : "/";
}
