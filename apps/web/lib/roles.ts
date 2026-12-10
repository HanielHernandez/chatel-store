const adminRoles = new Set(["ADMIN", "SUPER_ADMIN"]);

function hasRole(role: string | null | undefined, wanted: string): boolean {
  if (!role) {
    return false;
  }

  return role.split(",").some((part) => part.trim() === wanted);
}

export function isAdminRole(role: string | null | undefined): boolean {
  if (!role) {
    return false;
  }

  return role.split(",").some((part) => adminRoles.has(part.trim()));
}

export function isBusinessOwnerRole(role: string | null | undefined): boolean {
  return hasRole(role, "BUSINESS_OWNER");
}

/** A customer with no admin or store role: sees only their own orders. */
export function isCustomerOnly(role: string | null | undefined): boolean {
  return (
    hasRole(role, "CUSTOMER") &&
    !isAdminRole(role) &&
    !isBusinessOwnerRole(role)
  );
}

export function canUseDashboard(role: string | null | undefined): boolean {
  return isAdminRole(role) || isBusinessOwnerRole(role) || isCustomerOnly(role);
}

export const customerOrdersPath = "/dashboard/orders";

export function homePathForRole(role: string): "/dashboard" | "/" {
  return isAdminRole(role) || isBusinessOwnerRole(role) ? "/dashboard" : "/";
}
