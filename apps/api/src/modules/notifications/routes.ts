import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { authenticate } from "../../auth/session.js";
import { currentDatabase, keepDatabaseOpenUntil } from "../../db/client.js";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import { listAfter, summary } from "./repository.js";
import {
  listNotificationsQuerySchema,
  markReadSchema,
  streamQuerySchema,
} from "./schemas.js";
import { listNotifications, markNotificationsRead } from "./service.js";

/** How often an open stream looks for new notifications. */
export const streamPollMs = 4000;
/** A comment line this often keeps proxies from closing a quiet stream. */
const pingMs = 25_000;
/**
 * A stream ends after this long and the browser reconnects (EventSource
 * does it by itself, sending Last-Event-ID), so no Worker invocation and
 * database connection stays open for hours.
 */
export const streamMaxMs = 2 * 60 * 1000;
/** Tells EventSource to wait this long before reconnecting. */
const retryMs = 3000;

function readCursor(value: string | undefined): number | undefined {
  if (!value || !/^\d{1,15}$/.test(value)) {
    return undefined;
  }
  return Number(value);
}

/**
 * The signed-in user's notifications: import progress and results, and
 * their stores' status changes. Written by triggers (migration 0034).
 */
export const notificationRoutes = new Hono();

notificationRoutes.get(
  "/",
  authenticate,
  validate("query", listNotificationsQuerySchema),
  async (c) => {
    return ok(c, await listNotifications(c.get("actor"), c.req.valid("query")));
  },
);

notificationRoutes.post(
  "/read",
  authenticate,
  validate("json", markReadSchema),
  async (c) => {
    return ok(
      c,
      await markNotificationsRead(c.get("actor"), c.req.valid("json")),
    );
  },
);

/**
 * Server-Sent Events: `ready` once (its id is where the stream starts),
 * then one `notification` event per new notification, its id being the
 * notification's. Resumes after Last-Event-ID (or `?after=`) so nothing
 * is lost across reconnects; without either it starts at the newest.
 * The stream looks at the database every few seconds and closes after a
 * few minutes; the browser reconnects.
 */
notificationRoutes.get(
  "/stream",
  authenticate,
  validate("query", streamQuerySchema),
  (c) => {
    const actor = c.get("actor");
    const resumeFrom =
      readCursor(c.req.header("last-event-id")) ?? c.req.valid("query").after;
    // The response outlives this handler; keep its connection until it ends.
    const database = currentDatabase();
    let finish: () => void = () => {};
    keepDatabaseOpenUntil(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    c.header("X-Accel-Buffering", "no");

    return streamSSE(
      c,
      async (stream) => {
        // A closed tab: stop at once instead of at the next write.
        c.req.raw.signal?.addEventListener("abort", () => stream.abort());
        try {
          let cursor = resumeFrom ?? (await summary(actor.id, database)).lastId;
          await stream.writeSSE({
            event: "ready",
            id: String(cursor),
            retry: retryMs,
            data: JSON.stringify({ lastId: cursor }),
          });
          const startedAt = Date.now();
          let lastWrite = Date.now();
          while (!stream.aborted && Date.now() - startedAt < streamMaxMs) {
            await stream.sleep(streamPollMs);
            if (stream.aborted) {
              break;
            }
            const items = await listAfter(actor.id, cursor, 50, database);
            for (const item of items) {
              await stream.writeSSE({
                event: "notification",
                id: String(item.id),
                data: JSON.stringify(item),
              });
              cursor = item.id;
              lastWrite = Date.now();
            }
            if (Date.now() - lastWrite >= pingMs) {
              await stream.write(": ping\n\n");
              lastWrite = Date.now();
            }
          }
        } finally {
          finish();
        }
      },
      async (error) => {
        // A closed browser tab ends the stream with a failed write.
        if (
          !(
            error instanceof Error && /abort|closed|cancel/i.test(error.message)
          )
        ) {
          console.error("Notification stream failed:", error);
        }
      },
    );
  },
);
