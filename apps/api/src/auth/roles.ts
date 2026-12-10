export const ROLES = {
  SUPER_ADMIN: "SUPER_ADMIN",
  ADMIN: "ADMIN",
  CUSTOMER: "CUSTOMER",
  BUSINESS_OWNER: "BUSINESS_OWNER",
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

const roleCreators: Record<Role, readonly Role[]> = {
  SUPER_ADMIN: [],
  ADMIN: [ROLES.SUPER_ADMIN],
  CUSTOMER: [ROLES.SUPER_ADMIN, ROLES.ADMIN],
  BUSINESS_OWNER: [ROLES.SUPER_ADMIN, ROLES.ADMIN],
};

const knownRoles = new Set<string>(Object.values(ROLES));

export function isRole(value: string): value is Role {
  return knownRoles.has(value);
}

export function parseRoles(value: string | null | undefined): string[] {
  if (!value) {
    return [];
  }

  return value
    .split(",")
    .map((role) => role.trim())
    .filter((role) => role.length > 0);
}

export function canAssignRole(
  actorRoles: readonly string[],
  targetRole: string,
): boolean {
  if (!isRole(targetRole)) {
    return false;
  }

  return roleCreators[targetRole].some((role) => actorRoles.includes(role));
}

export function canManageAccount(
  actorRoles: readonly string[],
  targetRoles: readonly string[],
): boolean {
  if (!targetRoles.includes(ROLES.SUPER_ADMIN)) {
    return true;
  }

  return actorRoles.includes(ROLES.SUPER_ADMIN);
}

export function isAdminRole(role: string | null | undefined): boolean {
  const roles = parseRoles(role);
  return roles.includes(ROLES.SUPER_ADMIN) || roles.includes(ROLES.ADMIN);
}

export function isBusinessOwnerRole(role: string | null | undefined): boolean {
  return parseRoles(role).includes(ROLES.BUSINESS_OWNER);
}
