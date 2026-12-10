import { isAdminRole, isBusinessOwnerRole } from "../../auth/roles.js";
import type { AuthUser } from "../../auth/session.js";

export function canCreateStore(actor: AuthUser): boolean {
  return isAdminRole(actor.role) || isBusinessOwnerRole(actor.role);
}

export function canManageStore(actor: AuthUser, ownerUserId: string): boolean {
  return isAdminRole(actor.role) || actor.id === ownerUserId;
}

export function canAssignStoreOwner(actor: AuthUser): boolean {
  return isAdminRole(actor.role);
}
