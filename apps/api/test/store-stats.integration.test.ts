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
const { categories, products, stores } = await import(
  "../src/db/schema/catalog.ts"
);
const { orders } = await import("../src/db/schema/orders.ts");
const { storeDailyStats, storeVisitorSeen } = await import(
  "../src/db/schema/stats.ts"
);
const { isBot, managuaDay, pruneVisitorKeys, visitorKey } = await import(
  "../src/modules/stats/service.ts"
);

const origin = "http://localhost:3001";
const password = "test-password-1";
const browser =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile";

async function databaseReady(): Promise<boolean> {
  try {
    await pool.query("select visitors from store_daily_stat limit 1");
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

type Stats = {
  days: number;
  from: string;
  to: string;
  daily: {
    date: string;
    storeViews: number;
    productViews: number;
    visitors: number;
    orders: number;
  }[];
  totals: {
    storeViews: number;
    productViews: number;
    visitors: number;
    orders: number;
    completedOrders: number;
    sales: { currency: string; total: number }[];
  };
};

describe("visitor keys", () => {
  it("differ by day and store and never hold the IP", () => {
    const key = visitorKey("2026-12-14", "store-a", "190.1.2.3", browser);
    assert.equal(key.length, 32);
    assert.ok(!key.includes("190"));
    assert.equal(
      key,
      visitorKey("2026-12-14", "store-a", "190.1.2.3", browser),
    );
    assert.notEqual(
      key,
      visitorKey("2026-12-15", "store-a", "190.1.2.3", browser),
    );
    assert.notEqual(
      key,
      visitorKey("2026-12-14", "store-b", "190.1.2.3", browser),
    );
  });

  it("uses Nicaragua's date and skips bots", () => {
    // 03:00 UTC is still the day before in Managua (UTC-6).
    assert.equal(managuaDay(new Date("2026-12-15T03:00:00Z")), "2026-12-14");
    assert.equal(managuaDay(new Date("2026-12-15T07:00:00Z")), "2026-12-15");
    assert.ok(isBot("Googlebot/2.1"));
    assert.ok(isBot("WhatsApp/2.23"));
    assert.ok(isBot(""));
    assert.ok(!isBot(browser));
  });
});

describe("store stats", {
  skip: ready ? false : "store stats are not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const storeCategoryId = randomUUID();
  const storeId = randomUUID();
  const draftStoreId = randomUUID();
  const productId = randomUUID();
  const draftProductId = randomUUID();
  const userIds: string[] = [];
  const owner = { id: "", cookie: "" };
  const other = { id: "", cookie: "" };
  const admin = { id: "", cookie: "" };

  async function account(label: string, role: string) {
    const email = `${label}-${stamp}@chatel.test`;
    const created = await auth.api.createUser({
      body: { email, password, name: label, role },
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

  function view(
    body: unknown,
    ip = "190.1.2.3",
    userAgent = browser,
  ): Promise<Response> {
    return app.request("/api/stats/views", {
      method: "POST",
      headers: {
        origin,
        "content-type": "application/json",
        "cf-connecting-ip": ip,
        "user-agent": userAgent,
      },
      body: JSON.stringify(body),
    });
  }

  async function counted(response: Response): Promise<boolean> {
    assert.equal(response.status, 202);
    return ((await response.json()) as { data: { counted: boolean } }).data
      .counted;
  }

  async function stats(cookie: string, query = "") {
    return app.request(`/api/stores/${storeId}/stats${query}`, {
      headers: { origin, cookie },
    });
  }

  before(async () => {
    Object.assign(owner, await account("stats-owner", ROLES.BUSINESS_OWNER));
    Object.assign(other, await account("stats-other", ROLES.BUSINESS_OWNER));
    Object.assign(admin, await account("stats-admin", ROLES.ADMIN));
    await db
      .insert(categories)
      .values({ id: storeCategoryId, name: `Stats ${stamp}` });
    for (const [id, status] of [
      [storeId, "ACTIVE"],
      [draftStoreId, "DRAFT"],
    ] as const) {
      await db.insert(stores).values({
        id,
        name: `Stats ${id.slice(0, 8)}`,
        slug: `stats-${id.slice(0, 8)}`,
        email: `stats-${id.slice(0, 8)}@chatel.test`,
        categoryId: storeCategoryId,
        ownerUserId: owner.id,
        status,
      });
    }
    await db.insert(products).values([
      {
        id: productId,
        storeId,
        name: "Café",
        price: 100,
        currency: "NIO",
        status: "ACTIVE",
      },
      {
        id: draftProductId,
        storeId,
        name: "Borrador",
        status: "DRAFT",
      },
    ]);
    const base = {
      storeId,
      customerId: other.id,
      currency: "NIO" as const,
      subtotal: 150,
      fulfillment: "pickup" as const,
      contactName: "Cliente",
      contactPhone: "88888888",
    };
    await db.insert(orders).values([
      {
        ...base,
        id: randomUUID(),
        status: "completed",
        idempotencyKey: randomUUID(),
      },
      {
        ...base,
        id: randomUUID(),
        status: "pending",
        idempotencyKey: randomUUID(),
      },
      {
        ...base,
        id: randomUUID(),
        status: "completed",
        idempotencyKey: randomUUID(),
        // Outside a 7-day window, inside 30 days.
        createdAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
      },
    ]);
  });

  after(async () => {
    await db.delete(orders).where(eq(orders.storeId, storeId));
    await db
      .delete(storeDailyStats)
      .where(inArray(storeDailyStats.storeId, [storeId, draftStoreId]));
    await db
      .delete(products)
      .where(inArray(products.storeId, [storeId, draftStoreId]));
    await db.delete(stores).where(inArray(stores.id, [storeId, draftStoreId]));
    await db.delete(categories).where(eq(categories.id, storeCategoryId));
    await db.delete(user).where(inArray(user.id, userIds));
  });

  it("counts store and product views, and each visitor once a day", async () => {
    assert.equal(await counted(await view({ storeId })), true);
    assert.equal(await counted(await view({ storeId })), true);
    assert.equal(await counted(await view({ storeId, productId })), true);
    assert.equal(await counted(await view({ storeId }, "190.9.9.9")), true);

    const [row] = await db
      .select()
      .from(storeDailyStats)
      .where(eq(storeDailyStats.storeId, storeId));
    assert.equal(row?.storeViews, 3);
    assert.equal(row?.productViews, 1);
    assert.equal(row?.visitors, 2);
  });

  it("ignores bots and pages that aren't public", async () => {
    assert.equal(
      await counted(await view({ storeId }, "1.1.1.1", "Googlebot/2.1")),
      false,
    );
    assert.equal(await counted(await view({ storeId: draftStoreId })), false);
    assert.equal(
      await counted(await view({ storeId, productId: draftProductId })),
      false,
    );
    // A product of another store doesn't count for this one.
    assert.equal(
      await counted(await view({ storeId: draftStoreId, productId })),
      false,
    );
    assert.equal((await view({ storeId: "nope" })).status, 400);
  });

  it("shows the owner and admins every day of the period", async () => {
    for (const cookie of [owner.cookie, admin.cookie]) {
      const response = await stats(cookie, "?days=7");
      assert.equal(response.status, 200);
      const body = ((await response.json()) as { data: Stats }).data;
      assert.equal(body.daily.length, 7);
      assert.equal(body.to, managuaDay(new Date()));
      const today = body.daily.at(-1);
      assert.equal(today?.storeViews, 3);
      assert.equal(today?.visitors, 2);
      assert.equal(today?.orders, 2);
      assert.equal(body.totals.orders, 2);
      assert.equal(body.totals.completedOrders, 1);
      assert.deepEqual(body.totals.sales, [{ currency: "NIO", total: 150 }]);
    }

    const month = (
      (await (await stats(owner.cookie)).json()) as { data: Stats }
    ).data;
    assert.equal(month.days, 30);
    assert.equal(month.daily.length, 30);
    assert.equal(month.totals.orders, 3);
    assert.deepEqual(month.totals.sales, [{ currency: "NIO", total: 300 }]);
  });

  it("hides a store's stats from other owners and odd periods", async () => {
    assert.equal((await stats(other.cookie)).status, 404);
    assert.equal((await stats(owner.cookie, "?days=12")).status, 400);
    assert.equal(
      (await app.request(`/api/stores/${storeId}/stats`)).status,
      401,
    );
  });

  it("forgets visitor keys of past days", async () => {
    const old = managuaDay(new Date(), -3);
    await db
      .insert(storeVisitorSeen)
      .values({ day: old, visitor: `test-${stamp}` });
    assert.ok((await pruneVisitorKeys()) >= 1);
    const left = await db
      .select()
      .from(storeVisitorSeen)
      .where(eq(storeVisitorSeen.day, old));
    assert.equal(left.length, 0);
    // Today's keys stay, so a visitor isn't counted again.
    assert.equal(await counted(await view({ storeId })), true);
    const [row] = await db
      .select()
      .from(storeDailyStats)
      .where(eq(storeDailyStats.storeId, storeId));
    assert.equal(row?.visitors, 2);
  });
});
