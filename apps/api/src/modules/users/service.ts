import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  or,
} from "drizzle-orm";
import { parseRoles, ROLES } from "../../auth/roles.js";
import type { AuthUser } from "../../auth/session.js";
import { db } from "../../db/client.js";
import { user } from "../../db/schema/auth.js";
import { stores } from "../../db/schema/catalog.js";
import { ApiError } from "../../http/errors.js";
import type { Page } from "../../http/list-query.js";
import type { ListUsersQuery, UserResponse } from "./schemas.js";

/**
 * Every account, newest first, for super admins. Changing a role or blocking
 * an account goes through Better Auth's `/api/auth/admin/*` endpoints.
 */
export async function listUsers(
  actor: AuthUser,
  query: ListUsersQuery,
): Promise<Page<UserResponse>> {
  if (!parseRoles(actor.role).includes(ROLES.SUPER_ADMIN)) {
    throw new ApiError(403, "FORBIDDEN", "Only a super admin can see users.");
  }

  const term = query.q ? `%${query.q.replace(/[\\%_]/g, "\\$&")}%` : null;
  const where = and(
    query.role ? eq(user.role, query.role) : undefined,
    term ? or(ilike(user.name, term), ilike(user.email, term)) : undefined,
  );

  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        banned: user.banned,
        createdAt: user.createdAt,
      })
      .from(user)
      .where(where)
      .orderBy(desc(user.createdAt), desc(user.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    db.select({ value: count() }).from(user).where(where),
  ]);

  const owned =
    rows.length === 0
      ? []
      : await db
          .select({
            id: stores.id,
            name: stores.name,
            ownerUserId: stores.ownerUserId,
          })
          .from(stores)
          .where(
            and(
              inArray(
                stores.ownerUserId,
                rows.map((row) => row.id),
              ),
              isNull(stores.deletedAt),
            ),
          )
          .orderBy(asc(stores.name));

  return {
    items: rows.map((row) => ({
      ...row,
      banned: row.banned ?? false,
      stores: owned
        .filter((store) => store.ownerUserId === row.id)
        .map((store) => ({ id: store.id, name: store.name })),
      createdAt: row.createdAt.toISOString(),
    })),
    page: query.page,
    pageSize: query.pageSize,
    total: total?.value ?? 0,
  };
}
