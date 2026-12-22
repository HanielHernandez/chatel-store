import { and, eq } from "drizzle-orm";
import { ROLES } from "../../auth/roles.js";
import type { AuthUser } from "../../auth/session.js";
import { db } from "../../db/client.js";
import { user } from "../../db/schema/auth.js";
import { oauthConsent } from "../../db/schema/oauth.js";

/**
 * The account behind a verified token, or null when it can't be used any
 * more. A token lives until it expires, so a ban or a disconnected
 * assistant is checked here on every call.
 *
 * Everyone acts as a store owner, admins too: an assistant must never
 * inherit access to every store.
 */
export async function findMcpActor(
  userId: string,
  clientId: string,
): Promise<AuthUser | null> {
  const [row] = await db
    .select({ id: user.id, banned: user.banned })
    .from(user)
    .innerJoin(
      oauthConsent,
      and(
        eq(oauthConsent.userId, user.id),
        eq(oauthConsent.clientId, clientId),
      ),
    )
    .where(eq(user.id, userId))
    .limit(1);
  if (!row || row.banned) {
    return null;
  }
  return { id: row.id, role: ROLES.BUSINESS_OWNER };
}
