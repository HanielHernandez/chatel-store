import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
} from "better-auth/api";
import {
  canAssignRole,
  canManageAccount,
  isRole,
  parseRoles,
  ROLES,
} from "./roles.js";
import { requireTermsOnSignUp } from "./terms.js";

const roleAssignmentPaths = new Set([
  "/admin/create-user",
  "/admin/set-role",
  "/admin/update-user",
]);

const accountManagementPaths = new Set([
  "/admin/set-role",
  "/admin/update-user",
  "/admin/ban-user",
  "/admin/unban-user",
  "/admin/remove-user",
  "/admin/set-user-password",
  "/admin/impersonate-user",
]);

type SessionUser = {
  role?: string | null;
};

function readRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return {};
}

function readRoleList(value: unknown): string[] {
  if (typeof value === "string") {
    return parseRoles(value);
  }

  if (Array.isArray(value)) {
    return value.filter((role): role is string => typeof role === "string");
  }

  return [];
}

function rolesRequested(path: string, body: Record<string, unknown>): string[] {
  if (path === "/admin/create-user") {
    return readRoleList(body.role ?? ROLES.CUSTOMER);
  }

  if (path === "/admin/set-role") {
    return readRoleList(body.role);
  }

  const data = readRecord(body.data);
  if (!Object.hasOwn(data, "role")) {
    return [];
  }

  return readRoleList(data.role);
}

export const guardAuthRequests = createAuthMiddleware(async (ctx) => {
  requireTermsOnSignUp(ctx.path, ctx.body);

  const assignsRole = roleAssignmentPaths.has(ctx.path);
  const managesAccount = accountManagementPaths.has(ctx.path);

  if (!assignsRole && !managesAccount) {
    return;
  }

  if (!ctx.request && !ctx.headers) {
    return;
  }

  const session = await getSessionFromCtx(ctx);
  if (!session) {
    throw new APIError("UNAUTHORIZED", {
      message: "Sign in is required.",
    });
  }

  const actorRoles = parseRoles((session.user as SessionUser).role);
  const body = readRecord(ctx.body);

  if (managesAccount && typeof body.userId === "string") {
    const target = await ctx.context.internalAdapter.findUserById(body.userId);
    const targetRoles = parseRoles((target as SessionUser | null)?.role);

    if (target && !canManageAccount(actorRoles, targetRoles)) {
      throw new APIError("FORBIDDEN", {
        message: "Only a super admin can manage a super admin account.",
      });
    }
  }

  if (!assignsRole) {
    return;
  }

  for (const role of rolesRequested(ctx.path, body)) {
    if (!isRole(role)) {
      throw new APIError("BAD_REQUEST", {
        message: "Unknown role.",
      });
    }

    if (!canAssignRole(actorRoles, role)) {
      throw new APIError("FORBIDDEN", {
        message: "You cannot assign that role.",
      });
    }
  }
});
