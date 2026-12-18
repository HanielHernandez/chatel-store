import { z } from "zod";
import type { NotificationType } from "../../db/schema/notifications.js";

const cursor = z.coerce.number().int().min(0);

export const listNotificationsQuerySchema = z.object({
  /** Only notifications after this id, oldest first (the polling fallback). */
  after: cursor.optional(),
  /** The bell's next page ("Cargar más"): notifications older than this id. */
  before: cursor.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export type ListNotificationsQuery = z.infer<
  typeof listNotificationsQuerySchema
>;

export const markReadSchema = z.strictObject({
  /** Marks read every notification up to this id; all of them when missing. */
  upTo: cursor.optional(),
});

export type MarkReadInput = z.infer<typeof markReadSchema>;

export const streamQuerySchema = z.object({
  /** Where to resume when the browser has no Last-Event-ID yet. */
  after: cursor.optional(),
});

export type NotificationItem = {
  id: number;
  type: NotificationType;
  storeId: string | null;
  importJobId: string | null;
  data: Record<string, unknown>;
  createdAt: string;
  read: boolean;
};

export type NotificationPage = {
  items: NotificationItem[];
  /** For the bell's pages: there are older notifications than these. */
  hasMore: boolean;
  /** Unread notifications the bell counts (progress ones are born read). */
  unread: number;
  /** The newest id the user has; resume the stream or polling after it. */
  lastId: number;
};
