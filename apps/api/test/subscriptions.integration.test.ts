import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { and, eq, inArray } from "drizzle-orm";

process.env.NODE_ENV = "test";

const { app } = await import("../src/app.ts");
const { auth } = await import("../src/auth/auth.ts");
const { ROLES } = await import("../src/auth/roles.ts");
const { db, pool } = await import("../src/db/client.ts");
const { user } = await import("../src/db/schema/auth.ts");
const { categories, stores } = await import("../src/db/schema/catalog.ts");
const { ownerSubscriptions, plans, subscriptionNotices, subscriptionPayments } =
  await import("../src/db/schema/plans.ts");
const { daysLeft, runSubscriptionChecks, subscriptionStatus } = await import(
  "../src/modules/subscriptions/service.ts"
);

const origin = "http://localhost:3001";
const password = "test-password-1";
const day = 24 * 60 * 60 * 1000;

async function databaseReady(): Promise<boolean> {
  try {
    await pool.query('select 1 from "subscription_notice" limit 1');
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

describe("subscription status", () => {
  it("counts calendar days in Nicaragua", () => {
    // 8:00 in Managua on Dec 14; ends 23:00 Managua on Dec 21.
    const now = new Date("2026-12-14T14:00:00Z");
    assert.equal(daysLeft(new Date("2026-12-22T05:00:00Z"), now), 7);
    assert.equal(daysLeft(new Date("2026-12-15T05:59:00Z"), now), 0);
    assert.equal(daysLeft(new Date("2026-12-15T06:00:00Z"), now), 1);
  });

  it("names the status of a paid time", () => {
    const now = new Date("2026-12-14T14:00:00Z");
    assert.equal(subscriptionStatus(null, now), "NONE");
    assert.equal(
      subscriptionStatus(new Date(now.getTime() - 1), now),
      "EXPIRED",
    );
    assert.equal(
      subscriptionStatus(new Date(now.getTime() + 3 * day), now),
      "EXPIRING",
    );
    assert.equal(
      subscriptionStatus(new Date(now.getTime() + 20 * day), now),
      "CURRENT",
    );
  });
});

describe("subscriptions", {
  concurrency: 1,
  skip: ready ? false : "subscription tables are not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const planId = `sub-${stamp}`;
  const categoryId = randomUUID();
  const userIds: string[] = [];
  const cookies = { admin: "", owner: "" };
  const owner = { id: "", storeId: randomUUID(), draftId: randomUUID() };
  const late = { id: "", storeId: randomUUID() };

  async function account(name: string, role: string) {
    const email = `${name}-${stamp}@chatel.test`;
    const created = await auth.api.createUser({
      body: { email, password, name, role },
    });
    userIds.push(created.user.id);
    const signIn = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
    });
    return { id: created.user.id, email, cookie: sessionCookie(signIn) };
  }

  function call(method: string, path: string, cookie: string, body?: unknown) {
    return app.request(path, {
      method,
      headers: { origin, cookie, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  async function store(
    id: string,
    ownerUserId: string,
    status: "ACTIVE" | "DRAFT",
  ) {
    await db.insert(stores).values({
      id,
      name: `Tienda ${id.slice(0, 6)}`,
      slug: `sub-${id}`,
      email: `${id.slice(0, 6)}@chatel.test`,
      categoryId,
      ownerUserId,
      status,
    });
  }

  async function storeRow(id: string) {
    const [row] = await db.select().from(stores).where(eq(stores.id, id));
    assert.ok(row);
    return row;
  }

  before(async () => {
    await db.insert(plans).values({ id: planId, name: "Sub", price: 200 });
    await db
      .insert(categories)
      .values({ id: categoryId, name: `Sub ${stamp}` });
    const admin = await account("admin", ROLES.ADMIN);
    cookies.admin = admin.cookie;
    const signedIn = await account("owner", ROLES.BUSINESS_OWNER);
    owner.id = signedIn.id;
    cookies.owner = signedIn.cookie;
    late.id = (await account("late", ROLES.BUSINESS_OWNER)).id;

    // Ends in 7 days and a bit; the other ended yesterday.
    await db.insert(ownerSubscriptions).values([
      {
        userId: owner.id,
        planId,
        price: 150,
        paidUntil: new Date(Date.now() + 7 * day + 60_000),
      },
      {
        userId: late.id,
        planId,
        price: 150,
        paidUntil: new Date(Date.now() - day),
      },
    ]);
    await store(owner.storeId, owner.id, "ACTIVE");
    await store(owner.draftId, owner.id, "DRAFT");
    await store(late.storeId, late.id, "ACTIVE");
  });

  after(async () => {
    await db
      .delete(stores)
      .where(inArray(stores.id, [owner.storeId, owner.draftId, late.storeId]));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.delete(user).where(inArray(user.id, userIds));
    await db.delete(plans).where(eq(plans.id, planId));
  });

  it("reminds once, and suspends expired owners' active stores once", async () => {
    const first = await runSubscriptionChecks();
    assert.ok(first.reminders >= 1);
    const notices = await db
      .select()
      .from(subscriptionNotices)
      .where(inArray(subscriptionNotices.userId, [owner.id, late.id]));
    assert.deepEqual(
      notices
        .map((n) => `${n.userId === owner.id ? "owner" : "late"}:${n.kind}`)
        .sort(),
      ["late:SUSPENDED", "owner:EXPIRES_IN_7_DAYS"],
    );

    const suspended = await storeRow(late.storeId);
    assert.equal(suspended.status, "SUSPENDED");
    assert.equal(suspended.suspendedForPayment, true);
    assert.equal((await storeRow(owner.storeId)).status, "ACTIVE");

    // The public doesn't see why.
    const page = await app.request(`/api/stores/slug/sub-${late.storeId}`);
    assert.equal(page.status, 403);
    const body = (await page.json()) as {
      error: { code: string; details: { reason: string | null } };
    };
    assert.equal(body.error.code, "STORE_SUSPENDED");
    assert.equal(body.error.details.reason, null);

    // An admin reactivates it as a favor: the next run leaves it alone.
    await db
      .update(stores)
      .set({ status: "ACTIVE", suspendedForPayment: false, statusReason: null })
      .where(eq(stores.id, late.storeId));
    const second = await runSubscriptionChecks();
    assert.equal((await storeRow(late.storeId)).status, "ACTIVE");
    const again = await db
      .select()
      .from(subscriptionNotices)
      .where(inArray(subscriptionNotices.userId, [owner.id, late.id]));
    assert.equal(again.length, 2);
    assert.equal(second.reminders, 0);
    // Suspend it again for the renewal test below.
    await db
      .update(stores)
      .set({
        status: "SUSPENDED",
        suspendedForPayment: true,
        statusReason: "El plan de la tienda venció.",
      })
      .where(eq(stores.id, late.storeId));
  });

  it("sends the 1-day reminder the day before", async () => {
    const result = await runSubscriptionChecks(
      new Date(Date.now() + 6.5 * day),
    );
    assert.ok(result.reminders >= 1);
    const [notice] = await db
      .select()
      .from(subscriptionNotices)
      .where(
        and(
          eq(subscriptionNotices.userId, owner.id),
          eq(subscriptionNotices.kind, "EXPIRES_IN_1_DAY"),
        ),
      );
    assert.ok(notice);
  });

  it("registers a payment from today when late, and reactivates the store", async () => {
    const before = Date.now();
    const response = await call(
      "POST",
      `/api/subscriptions/${late.id}/payments`,
      cookies.admin,
      { months: 2, paymentReference: "BAC-123" },
    );
    assert.equal(response.status, 201);
    const body = (await response.json()) as {
      data: {
        paidUntil: string;
        reactivated: string[];
        payment: { amount: number; months: number; recordedBy: string };
      };
    };
    assert.equal(body.data.payment.amount, 300);
    assert.equal(body.data.reactivated.length, 1);
    const paidUntil = new Date(body.data.paidUntil).getTime();
    assert.ok(paidUntil > before + 58 * day && paidUntil < before + 63 * day);

    const reactivated = await storeRow(late.storeId);
    assert.equal(reactivated.status, "ACTIVE");
    assert.equal(reactivated.suspendedForPayment, false);
    assert.equal(reactivated.statusReason, null);
  });

  it("extends from the current end when paid early", async () => {
    const [current] = await db
      .select()
      .from(ownerSubscriptions)
      .where(eq(ownerSubscriptions.userId, owner.id));
    assert.ok(current);
    const response = await call(
      "POST",
      `/api/subscriptions/${owner.id}/payments`,
      cookies.admin,
      { months: 1, amount: 150, paymentReference: "LAFISE-9" },
    );
    assert.equal(response.status, 201);
    const [renewed] = await db
      .select()
      .from(ownerSubscriptions)
      .where(eq(ownerSubscriptions.userId, owner.id));
    assert.ok(renewed);
    const gained = renewed.paidUntil.getTime() - current.paidUntil.getTime();
    assert.ok(gained >= 28 * day && gained <= 31 * day);

    const payments = await db
      .select()
      .from(subscriptionPayments)
      .where(eq(subscriptionPayments.userId, owner.id));
    assert.equal(payments.length, 1);
    assert.equal(
      payments[0]?.periodStart.getTime(),
      current.paidUntil.getTime(),
    );
  });

  it("lists owners for admins only, filtered by status", async () => {
    const forbidden = await call("GET", "/api/subscriptions", cookies.owner);
    assert.equal(forbidden.status, 403);
    const listed = await call(
      "GET",
      `/api/subscriptions?q=${stamp}&pageSize=50`,
      cookies.admin,
    );
    assert.equal(listed.status, 200);
    const body = (await listed.json()) as {
      data: {
        items: { owner: { id: string }; status: string; stores: unknown[] }[];
      };
    };
    const mine = body.data.items.find((item) => item.owner.id === owner.id);
    assert.equal(mine?.status, "CURRENT");
    assert.equal(mine?.stores.length, 2);
    assert.ok(!body.data.items.some((item) => userIds[0] === item.owner.id));

    const history = await call(
      "GET",
      `/api/subscriptions/${late.id}/payments`,
      cookies.admin,
    );
    const payments = (await history.json()) as {
      data: { items: { paymentReference: string }[] };
    };
    assert.deepEqual(
      payments.data.items.map((p) => p.paymentReference),
      ["BAC-123"],
    );
  });

  it("keeps an expired owner from publishing a draft", async () => {
    await db
      .update(ownerSubscriptions)
      .set({ paidUntil: new Date(Date.now() - 1000) })
      .where(eq(ownerSubscriptions.userId, owner.id));
    const response = await call(
      "PATCH",
      `/api/stores/${owner.draftId}/status`,
      cookies.owner,
      { status: "ACTIVE" },
    );
    assert.equal(response.status, 409);
    const body = (await response.json()) as { error: { code: string } };
    assert.equal(body.error.code, "SUBSCRIPTION_EXPIRED");
  });

  it("clears the payment flag when an admin suspends a store", async () => {
    await db
      .update(stores)
      .set({ status: "SUSPENDED", suspendedForPayment: true })
      .where(eq(stores.id, owner.storeId));
    const response = await call(
      "PATCH",
      `/api/stores/${owner.storeId}/status`,
      cookies.admin,
      { status: "SUSPENDED", reason: "Productos prohibidos" },
    );
    assert.equal(response.status, 200);
    const row = await storeRow(owner.storeId);
    assert.equal(row.suspendedForPayment, false);
    assert.equal(row.statusReason, "Productos prohibidos");
  });
});
