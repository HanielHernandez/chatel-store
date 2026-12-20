import {
  bigint,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { stores } from "./catalog.js";
import { importJobs } from "./imports.js";

/**
 * - import_progress: an import went to queued or processing. Only for live
 *   screens, so it is born read and never listed in the bell.
 * - import_review / import_failed / import_completed: an import is ready to
 *   review, could not be read, or its products were saved.
 * - store_status: one of the user's stores changed status (published,
 *   suspended, reactivated, closed).
 * - order_status: the store moved one of the user's orders (accepted,
 *   ready, completed, rejected). Only for the buyer; their own cancel isn't.
 * - order_new: a customer placed an order at one of the user's stores
 *   (migration 0040), for the store's owner.
 * - order_total: the store set the delivery fee or an adjustment of one of
 *   the user's pending orders, so its total changed.
 * - whatsapp_handoff: the WhatsApp assistant passed a customer's chat to
 *   the store's owner (written by the API, not a trigger).
 */
export const notificationTypes = [
  "import_progress",
  "import_review",
  "import_failed",
  "import_completed",
  "store_status",
  "order_status",
  "order_total",
  "order_new",
  "whatsapp_handoff",
] as const;

export type NotificationType = (typeof notificationTypes)[number];

/**
 * Something that happened for one user, written by database triggers on
 * `import_jobs` and `store` (migration 0034) and `orders` (migration 0039), so every code path that
 * changes a status records it. The id only grows, so it is also the
 * position the live stream (`GET /api/notifications/stream`) resumes from.
 * Rows are kept: only `import_progress` ones, never listed, are deleted by
 * the daily cron.
 */
export const notifications = pgTable(
  "notification",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: varchar("type", { length: 30 }).$type<NotificationType>().notNull(),
    storeId: text("store_id").references(() => stores.id, {
      onDelete: "cascade",
    }),
    importJobId: text("import_job_id").references(() => importJobs.id, {
      onDelete: "cascade",
    }),
    /** What the web app needs to word it; see `NotificationData` in the API. */
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (table) => [
    index("notification_user_id_id_idx").on(table.userId, table.id),
    index("notification_created_at_idx").on(table.createdAt),
  ],
);
