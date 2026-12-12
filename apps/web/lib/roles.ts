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

export function isSuperAdminRole(role: string | null | undefined): boolean {
  return hasRole(role, "SUPER_ADMIN");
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

/** The signed-in user's own orders, inside the public site. */
export const myOrdersPath = "/orders";

/** The signed-in user's own profile, inside the public site. */
export const myProfilePath = "/profile";

export function homePathForRole(role: string): "/dashboard" | "/" {
  return isAdminRole(role) || isBusinessOwnerRole(role) ? "/dashboard" : "/";
}

/** The query parameter that carries where to return after signing in. */
export const callbackParam = "callbackURL";

/**
 * A same-site path to return to after signing in, or null. Only paths that
 * start with one "/" are accepted, so the parameter cannot send the visitor
 * to another site ("//evil.com", "https://…", "/\evil.com").
 */
export function safeCallbackPath(
  value: string | null | undefined,
): string | null {
  if (!value?.startsWith("/") || value.startsWith("//")) {
    return null;
  }
  if (
    value.includes("\\") ||
    [...value].some((char) => char.charCodeAt(0) < 0x20)
  ) {
    return null;
  }
  return value;
}

/** The login page, returning to `path` once signed in. */
export function loginPathWithCallback(path: string): string {
  return `/login?${callbackParam}=${encodeURIComponent(path)}`;
}
