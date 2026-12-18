import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { eq, inArray } from "drizzle-orm";

process.env.NODE_ENV = "test";

const { app } = await import("../src/app.ts");
const { auth } = await import("../src/auth/auth.ts");
const { ROLES } = await import("../src/auth/roles.ts");
const { db, pool } = await import("../src/db/client.ts");
const { user } = await import("../src/db/schema/auth.ts");
const { categories, stores } = await import("../src/db/schema/catalog.ts");
const { importJobs } = await import("../src/db/schema/imports.ts");
const { notifications } = await import("../src/db/schema/notifications.ts");
const { pruneNotifications } = await import(
  "../src/modules/notifications/service.ts"
);

const origin = "http://localhost:3001";
const password = "test-password-1";

async function databaseReady(): Promise<boolean> {
  try {
    await pool.query('select id from "notification" limit 1');
    return true;
  } catch {
    return false;
  }
}

const ready = await databaseReady();

function sessionCookie(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

type Event = { event: string; id: string | null; data: unknown };

/** Reads SSE events from a response body until `count` events arrived. */
async function readEvents(
  response: Response,
  count: number,
  timeoutMs = 15_000,
): Promise<Event[]> {
  const reader = (response.body as ReadableStream<Uint8Array>).getReader();
  const decoder = new TextDecoder();
  const events: Event[] = [];
  let buffer = "";
  const deadline = Date.now() + timeoutMs;
  try {
    while (events.length < count && Date.now() < deadline) {
      const next = await Promise.race([
        reader.read(),
        new Promise<null>((resolve) =>
          setTimeout(() => resolve(null), Math.max(0, deadline - Date.now())),
        ),
      ]);
      if (next === null) {
        break;
      }
      const { value, done } = next;
      if (done) {
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      let end = buffer.indexOf("\n\n");
      while (end !== -1) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        end = buffer.indexOf("\n\n");
        const fields = new Map<string, string>();
        for (const line of block.split("\n")) {
          const colon = line.indexOf(":");
          if (colon > 0) {
            fields.set(line.slice(0, colon), line.slice(colon + 1).trim());
          }
        }
        if (fields.has("data")) {
          events.push({
            event: fields.get("event") ?? "message",
            id: fields.get("id") ?? null,
            data: JSON.parse(fields.get("data") as string),
          });
        }
      }
    }
  } finally {
    await reader.cancel();
  }
  return events;
}

describe("notifications", {
  skip: ready ? false : "notification table is not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const categoryId = randomUUID();
  const storeId = randomUUID();
  const userIds: string[] = [];
  const owner = { id: "", cookie: "" };
  const other = { id: "", cookie: "" };

  async function account(label: string) {
    const email = `${label}-${stamp}@chatel.test`;
    const created = await auth.api.createUser({
      body: { email, password, name: label, role: ROLES.BUSINESS_OWNER },
    });
    userIds.push(created.user.id);
    const signIn = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(signIn.status, 200);
    return { id: created.user.id, cookie: sessionCookie(signIn) };
  }

  function get(path: string, cookie: string, headers: HeadersInit = {}) {
    return app.request(path, { headers: { origin, cookie, ...headers } });
  }

  async function newJob(status: "uploaded" | "queued" = "uploaded") {
    const jobId = randomUUID();
    await db.insert(importJobs).values({
      id: jobId,
      userId: owner.id,
      storeId,
      kind: "sheet",
      storageKey: `imports/${owner.id}/${jobId}/a.csv`,
      originalFilename: "precios.xlsx",
      status,
    });
    return jobId;
  }

  async function setStatus(
    jobId: string,
    status: typeof importJobs.$inferSelect.status,
    extra: Partial<typeof importJobs.$inferInsert> = {},
  ) {
    await db
      .update(importJobs)
      .set({ status, ...extra })
      .where(eq(importJobs.id, jobId));
  }

  before(async () => {
    Object.assign(owner, await account("notified"));
    Object.assign(other, await account("bystander"));
    await db
      .insert(categories)
      .values({ id: categoryId, name: `Notify ${stamp}` });
    await db.insert(stores).values({
      id: storeId,
      name: `Tienda ${stamp}`,
      slug: `notify-${stamp}`,
      email: `notify-${stamp}@chatel.test`,
      categoryId,
      ownerUserId: owner.id,
    });
  });

  after(async () => {
    await db.delete(importJobs).where(inArray(importJobs.userId, userIds));
    await db.delete(stores).where(eq(stores.id, storeId));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.delete(user).where(inArray(user.id, userIds));
  });

  it("records import status changes for the uploader", async () => {
    const jobId = await newJob();
    await setStatus(jobId, "queued");
    await setStatus(jobId, "processing");
    await setStatus(jobId, "review", { totalItems: 19 });
    await setStatus(jobId, "completed", {
      confirmResult: { created: 18, updated: 0, skipped: 1, invalid: 0 },
    });

    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.importJobId, jobId))
      .orderBy(notifications.id);
    assert.deepEqual(
      rows.map((row) => row.type),
      [
        "import_progress",
        "import_progress",
        "import_review",
        "import_completed",
      ],
    );
    assert.ok(rows.every((row) => row.userId === owner.id));
    // Progress is born read; results wait for the owner.
    assert.notEqual(rows[0]?.readAt, null);
    assert.equal(rows[2]?.readAt, null);
    assert.equal(rows[2]?.data.totalItems, 19);
    assert.deepEqual(rows[3]?.data.result, {
      created: 18,
      updated: 0,
      skipped: 1,
      invalid: 0,
    });
    assert.equal(rows[3]?.data.storeStatus, "DRAFT");
    assert.equal(rows[3]?.data.filename, "precios.xlsx");
  });

  it("records store status changes for the owner", async () => {
    await db
      .update(stores)
      .set({ status: "SUSPENDED", statusReason: "Revisión" })
      .where(eq(stores.id, storeId));
    // Saving without a status change adds nothing.
    await db
      .update(stores)
      .set({ statusReason: "Revisión 2" })
      .where(eq(stores.id, storeId));
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.storeId, storeId))
      .orderBy(notifications.id);
    const storeRows = rows.filter((row) => row.type === "store_status");
    assert.equal(storeRows.length, 1);
    assert.equal(storeRows[0]?.userId, owner.id);
    assert.equal(storeRows[0]?.data.from, "DRAFT");
    assert.equal(storeRows[0]?.data.status, "SUSPENDED");
    assert.equal(storeRows[0]?.data.reason, "Revisión");
    await db
      .update(stores)
      .set({ status: "DRAFT", statusReason: null })
      .where(eq(stores.id, storeId));
  });

  it("lists, counts and marks read only the user's own", async () => {
    const response = await get("/api/notifications", owner.cookie);
    assert.equal(response.status, 200);
    const page = (await response.json()).data;
    assert.ok(page.items.length >= 3);
    assert.ok(
      page.items.every(
        (item: { type: string }) => item.type !== "import_progress",
      ),
    );
    assert.ok(page.unread >= 3);
    assert.ok(page.lastId >= page.items[0].id);

    const theirs = (
      await (await get("/api/notifications", other.cookie)).json()
    ).data;
    assert.deepEqual(theirs, {
      items: [],
      hasMore: false,
      unread: 0,
      lastId: 0,
    });

    const since = await get(
      `/api/notifications?after=${page.lastId - 1}`,
      owner.cookie,
    );
    assert.deepEqual(
      (await since.json()).data.items.map((item: { id: number }) => item.id),
      [page.lastId],
    );

    const read = await app.request("/api/notifications/read", {
      method: "POST",
      headers: {
        origin,
        cookie: owner.cookie,
        "content-type": "application/json",
      },
      body: JSON.stringify({}),
    });
    assert.equal(read.status, 200);
    assert.deepEqual((await read.json()).data, { unread: 0 });
  });

  it("requires a session", async () => {
    assert.equal((await get("/api/notifications", "")).status, 401);
    assert.equal((await get("/api/notifications/stream", "")).status, 401);
  });

  it("streams new notifications and resumes after Last-Event-ID", async () => {
    const jobId = await newJob("queued");
    const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:3000";
    const response = await get("/api/notifications/stream", owner.cookie, {
      origin: webOrigin,
    });
    assert.equal(response.status, 200);
    assert.match(
      response.headers.get("content-type") ?? "",
      /^text\/event-stream/,
    );
    assert.equal(
      response.headers.get("access-control-allow-origin"),
      webOrigin,
    );
    assert.equal(
      response.headers.get("access-control-allow-credentials"),
      "true",
    );
    setTimeout(() => {
      void setStatus(jobId, "processing").then(() =>
        setStatus(jobId, "failed", { error: "No pudimos leerlo." }),
      );
    }, 200);
    const events = await readEvents(response, 3);
    assert.equal(events[0]?.event, "ready");
    const readyId = Number(events[0]?.id);
    assert.deepEqual(
      events.slice(1).map((event) => event.event),
      ["notification", "notification"],
    );
    const failed = events[2]?.data as {
      id: number;
      type: string;
      importJobId: string;
      data: { error: string };
    };
    assert.equal(failed.type, "import_failed");
    assert.equal(failed.importJobId, jobId);
    assert.equal(failed.data.error, "No pudimos leerlo.");
    assert.equal(Number(events[2]?.id), failed.id);

    // A reconnect with the first event's id gets what came after it.
    const resumed = await get("/api/notifications/stream", owner.cookie, {
      "last-event-id": String(readyId),
    });
    const replay = await readEvents(resumed, 3);
    assert.equal(replay[0]?.id, String(readyId));
    assert.deepEqual(
      replay.slice(1).map((event) => event.id),
      events.slice(1).map((event) => event.id),
    );

    // Another user's stream never sees them.
    const theirs = await get("/api/notifications/stream", other.cookie);
    const quiet = await readEvents(theirs, 2, 5000);
    assert.equal(quiet.length, 1);
    assert.equal(quiet[0]?.event, "ready");
  });

  it("pages the bell ten at a time, newest first", async () => {
    await db.insert(notifications).values(
      Array.from({ length: 12 }, (_, index) => ({
        userId: other.id,
        type: "store_status" as const,
        data: { status: "ACTIVE", n: index },
      })),
    );
    type Page = {
      data: { items: { id: number }[]; hasMore: boolean; unread: number };
    };
    const first = (await (
      await get("/api/notifications", other.cookie)
    ).json()) as Page;
    assert.equal(first.data.items.length, 10);
    assert.equal(first.data.hasMore, true);
    const ids = first.data.items.map((item) => item.id);
    assert.deepEqual(
      ids,
      [...ids].sort((a, b) => b - a),
    );
    const oldest = ids[ids.length - 1];
    const second = (await (
      await get(`/api/notifications?before=${oldest}`, other.cookie)
    ).json()) as Page;
    assert.equal(second.data.items.length, 2);
    assert.equal(second.data.hasMore, false);
    assert.ok(second.data.items.every((item) => item.id < (oldest ?? 0)));
    // Reading a page doesn't mark anything read.
    assert.equal(second.data.unread, 12);
  });

  it("keeps notifications, forgetting only import progress", async () => {
    const before = await db
      .select({ type: notifications.type })
      .from(notifications)
      .where(eq(notifications.userId, owner.id));
    await db
      .update(notifications)
      .set({ createdAt: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) })
      .where(eq(notifications.userId, owner.id));
    const deleted = await pruneNotifications();
    assert.ok(deleted >= 2);
    const left = await db
      .select({ type: notifications.type })
      .from(notifications)
      .where(eq(notifications.userId, owner.id));
    assert.equal(
      left.length,
      before.filter((row) => row.type !== "import_progress").length,
    );
    assert.ok(left.length > 0);
    assert.ok(left.every((row) => row.type !== "import_progress"));
  });
});
