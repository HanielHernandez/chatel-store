import {
  and,
  count,
  desc,
  eq,
  gt,
  isNull,
  lt,
  lte,
  max,
  or,
  sql,
} from "drizzle-orm";
import { type Database, db } from "../../db/client.js";
import { notifications } from "../../db/schema/notifications.js";
import type { NotificationItem } from "./schemas.js";

type Row = typeof notifications.$inferSelect;

function toItem(row: Row): NotificationItem {
  return {
    id: row.id,
    type: row.type,
    storeId: row.storeId,
    importJobId: row.importJobId,
    data: row.data,
    createdAt: row.createdAt.toISOString(),
    read: row.readAt !== null,
  };
}

/**
 * Hyperdrive caches reads for up to a minute unless the query uses a
 * volatile function. Every read here must see a row written a second ago,
 * so each one carries `now()`.
 */
const fresh = sql`${notifications.createdAt} <= now()`;

/** The newest notifications of a user, newest first, for the bell. */
export async function listLatest(
  userId: string,
  limit: number,
): Promise<NotificationItem[]> {
  const rows = await db
    .select()
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, userId),
        fresh,
        // Progress is only for live screens.
        sql`${notifications.type} <> 'import_progress'`,
      ),
    )
    .orderBy(desc(notifications.id))
    .limit(limit);
  return rows.map(toItem);
}

/** A user's notifications after `afterId`, oldest first. */
export async function listAfter(
  userId: string,
  afterId: number,
  limit: number,
  database: Database = db,
): Promise<NotificationItem[]> {
  const rows = await database
    .select()
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, userId),
        gt(notifications.id, afterId),
        fresh,
      ),
    )
    .orderBy(notifications.id)
    .limit(limit);
  return rows.map(toItem);
}

/** How many unread notifications the user has, and their newest id. */
export async function summary(
  userId: string,
  database: Database = db,
): Promise<{ unread: number; lastId: number }> {
  const [row] = await database
    .select({
      unread: count(sql`case when ${notifications.readAt} is null then 1 end`),
      lastId: max(notifications.id),
    })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), fresh));
  return { unread: Number(row?.unread ?? 0), lastId: Number(row?.lastId ?? 0) };
}

export async function markRead(userId: string, upTo?: number): Promise<void> {
  await db
    .update(notifications)
    .set({ readAt: sql`now()` })
    .where(
      and(
        eq(notifications.userId, userId),
        isNull(notifications.readAt),
        upTo === undefined ? undefined : lte(notifications.id, upTo),
      ),
    );
}

/**
 * Forgets old notifications, for the daily cron: progress ones after a
 * day, the rest after 30 days.
 */
export async function deleteOldNotifications(now: Date): Promise<number> {
  const day = 24 * 60 * 60 * 1000;
  const rows = await db
    .delete(notifications)
    .where(
      or(
        lt(notifications.createdAt, new Date(now.getTime() - 30 * day)),
        and(
          eq(notifications.type, "import_progress"),
          lt(notifications.createdAt, new Date(now.getTime() - day)),
        ),
      ),
    )
    .returning({ id: notifications.id });
  return rows.length;
}
