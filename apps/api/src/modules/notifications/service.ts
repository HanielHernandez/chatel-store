import type { AuthUser } from "../../auth/session.js";
import {
  deleteOldNotifications,
  listAfter,
  listLatest,
  markRead,
  summary,
} from "./repository.js";
import type {
  ListNotificationsQuery,
  MarkReadInput,
  NotificationPage,
} from "./schemas.js";

/**
 * The bell's list (newest first), or with `after` the notifications since
 * then (oldest first), which is how the web app polls when it can't keep
 * the live stream open.
 */
export async function listNotifications(
  actor: AuthUser,
  query: ListNotificationsQuery,
): Promise<NotificationPage> {
  const items =
    query.after === undefined
      ? await listLatest(actor.id, query.limit)
      : await listAfter(actor.id, query.after, query.limit);
  const { unread, lastId } = await summary(actor.id);
  return { items, unread, lastId };
}

export async function markNotificationsRead(
  actor: AuthUser,
  input: MarkReadInput,
): Promise<{ unread: number }> {
  await markRead(actor.id, input.upTo);
  const { unread } = await summary(actor.id);
  return { unread };
}

/** For the daily cron. */
export async function pruneNotifications(now = new Date()): Promise<number> {
  return deleteOldNotifications(now);
}
