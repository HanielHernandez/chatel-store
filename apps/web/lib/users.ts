import { apiRequest } from "@/lib/api";
import type { PageResult } from "@/lib/catalog";

export type UserRole = "SUPER_ADMIN" | "ADMIN" | "BUSINESS_OWNER" | "CUSTOMER";

export const userRoleLabels: Record<UserRole, string> = {
  SUPER_ADMIN: "Superadmin",
  ADMIN: "Admin",
  BUSINESS_OWNER: "Dueño de tienda",
  CUSTOMER: "Cliente",
};

export type UserRecord = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: UserRole | null;
  banned: boolean;
  stores: { id: string; name: string }[];
  createdAt: string;
};

/** Every account, newest first. Super admins only. */
export function listUsers(query: {
  page: number;
  pageSize: number;
  q?: string;
  role?: UserRole;
}) {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  });
  if (query.q) {
    params.set("q", query.q);
  }
  if (query.role) {
    params.set("role", query.role);
  }
  return apiRequest<PageResult<UserRecord>>(`/api/users?${params}`);
}

/** Better Auth answers without the API's `data` envelope. */
async function authAdmin(action: string, body: Record<string, string>) {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
  const response = await fetch(`${apiUrl}/api/auth/admin/${action}`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(
      response.status === 403
        ? "No tenés permiso para esta acción."
        : "No se pudo completar la acción.",
    );
  }
}

export function setUserRole(userId: string, role: UserRole) {
  return authAdmin("set-role", { userId, role });
}

/** Blocking signs the account out and refuses new sign-ins. */
export function setUserBlocked(userId: string, blocked: boolean) {
  return authAdmin(blocked ? "ban-user" : "unban-user", { userId });
}
