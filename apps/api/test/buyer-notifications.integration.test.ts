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
const { notifications } = await import("../src/db/schema/notifications.ts");

const origin = "http://localhost:3001";
const password = "test-password-1";

const ready = await pool
  .query('select customer_tour_seen_at from "user" limit 1')
  .then(() => true)
  .catch(() => false);

describe("buyer order notifications", {
  skip: ready ? false : "migration 0039 is not applied",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const categoryId = randomUUID();
  const storeId = randomUUID();
  const trackedId = randomUUID();
  const untrackedId = randomUUID();
  const userIds: string[] = [];
  let customerCookie = "";
  let ownerCookie = "";
  let keyCount = 0;

  async function signIn(email: string) {
    const response = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
    });
    return response.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
  }

  before(async () => {
    const ownerEmail = `own-bn-${stamp}@chatel.test`;
    const owner = await auth.api.createUser({
      body: {
        email: ownerEmail,
        password,
        name: "Owner",
        role: ROLES.BUSINESS_OWNER,
      },
    });
    const customerEmail = `cust-bn-${stamp}@chatel.test`;
    const customer = await auth.api.createUser({
      body: {
        email: customerEmail,
        password,
        name: "Ana Cliente",
        role: ROLES.CUSTOMER,
      },
    });
    userIds.push(owner.user.id, customer.user.id);
    ownerCookie = await signIn(ownerEmail);
    customerCookie = await signIn(customerEmail);
    await db
      .insert(categories)
      .values({ id: categoryId, name: `Notif ${stamp}` });
    await db.insert(stores).values({
      id: storeId,
      name: `Notif ${stamp}`,
      slug: `notif-${stamp}`,
      email: `notif-${stamp}@chatel.test`,
      categoryId,
      ownerUserId: owner.user.id,
      status: "ACTIVE",
    });
    await db.insert(products).values([
      {
        id: trackedId,
        storeId,
        name: "Queso",
        price: 100,
        currency: "NIO",
        stock: 5,
        status: "ACTIVE",
      },
      {
        id: untrackedId,
        storeId,
        name: "Pan",
        price: 20,
        currency: "NIO",
        status: "ACTIVE",
      },
    ]);
  });

  after(async () => {
    await db.delete(orders).where(eq(orders.storeId, storeId));
    await db.delete(products).where(eq(products.storeId, storeId));
    await db.delete(stores).where(eq(stores.id, storeId));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.delete(user).where(inArray(user.id, userIds));
  });

  function place() {
    keyCount += 1;
    return app.request("/api/orders", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin,
        cookie: customerCookie,
        "idempotency-key": `key-bn-${stamp}-${keyCount}`,
      },
      body: JSON.stringify({
        storeId,
        items: [{ productId: untrackedId, quantity: 2 }],
        fulfillment: "delivery",
        deliveryAddress: "Del parque 2c al sur",
        contactPhone: "8888 8888",
      }),
    });
  }

  function patch(cookie: string, orderId: string, path: string, body: object) {
    return app.request(`/api/orders/${orderId}/${path}`, {
      method: "PATCH",
      headers: { "content-type": "application/json", origin, cookie },
      body: JSON.stringify(body),
    });
  }

  type Item = {
    id: number;
    type: string;
    storeId: string | null;
    data: Record<string, unknown>;
    read: boolean;
  };

  async function bell(cookie: string) {
    const response = await app.request("/api/notifications?limit=50", {
      headers: { origin, cookie },
    });
    assert.equal(response.status, 200);
    return (
      (await response.json()) as {
        data: { items: Item[]; unread: number };
      }
    ).data;
  }

  async function placeOrder(): Promise<string> {
    const response = await place();
    assert.equal(response.status, 201);
    return ((await response.json()) as { data: { id: string } }).data.id;
  }

  it("tells the buyer each time the store moves their order", async () => {
    const orderId = await placeOrder();
    for (const status of ["accepted", "ready", "completed"]) {
      const moved = await patch(ownerCookie, orderId, "status", { status });
      assert.equal(moved.status, 200);
    }
    const { items, unread } = await bell(customerCookie);
    const mine = items.filter((item) => item.data.orderId === orderId);
    assert.deepEqual(
      mine.map((item) => [item.type, item.data.from, item.data.status]),
      [
        ["order_status", "ready", "completed"],
        ["order_status", "accepted", "ready"],
        ["order_status", "pending", "accepted"],
      ],
    );
    assert.equal(mine[0]?.storeId, storeId);
    assert.equal(mine[0]?.data.storeName, `Notif ${stamp}`);
    assert.equal(mine[0]?.data.storeSlug, `notif-${stamp}`);
    assert.ok(mine.every((item) => !item.read));
    assert.ok(unread >= 3);

    // The store's owner doesn't get the buyer's notices.
    const owner = await bell(ownerCookie);
    assert.ok(
      owner.items.every(
        (item) => item.type === "order_new" || item.data.orderId !== orderId,
      ),
    );
  });

  it("tells the buyer when the store changes the total or rejects", async () => {
    const orderId = await placeOrder();
    const priced = await patch(ownerCookie, orderId, "pricing", {
      deliveryFee: 50,
      adjustment: -10,
      adjustmentNote: "Descuento",
    });
    assert.equal(priced.status, 200);
    // Saving the same total again is not news.
    await patch(ownerCookie, orderId, "pricing", {
      deliveryFee: 50,
      adjustment: -10,
      adjustmentNote: "Descuento",
    });
    const rejected = await patch(ownerCookie, orderId, "status", {
      status: "rejected",
    });
    assert.equal(rejected.status, 200);

    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.storeId, storeId));
    const mine = rows
      .filter((row) => row.data.orderId === orderId && row.type !== "order_new")
      .sort((a, b) => a.id - b.id);
    assert.deepEqual(
      mine.map((row) => row.type),
      ["order_total", "order_status"],
    );
    assert.equal(mine[0]?.data.total, 80);
    assert.equal(mine[0]?.data.previousTotal, 40);
    assert.equal(mine[0]?.data.deliveryFee, 50);
    assert.equal(mine[0]?.data.adjustmentNote, "Descuento");
    assert.equal(mine[0]?.data.currency, "NIO");
    assert.equal(mine[1]?.data.status, "rejected");
  });

  it("tells the store's owner about each new order", async () => {
    const orderId = await placeOrder();
    const { items } = await bell(ownerCookie);
    const notice = items.find((item) => item.data.orderId === orderId);
    assert.equal(notice?.type, "order_new");
    assert.equal(notice?.storeId, storeId);
    assert.equal(notice?.read, false);
    assert.equal(notice?.data.contactName, "Ana Cliente");
    assert.equal(notice?.data.total, 40);
    assert.equal(notice?.data.fulfillment, "delivery");
    // The buyer doesn't get the store's notice.
    const buyer = await bell(customerCookie);
    assert.ok(
      buyer.items.every(
        (item) => !(item.type === "order_new" && item.data.orderId === orderId),
      ),
    );
  });

  it("stays quiet when the buyer cancels their own order", async () => {
    const orderId = await placeOrder();
    const cancelled = await patch(customerCookie, orderId, "status", {
      status: "cancelled",
    });
    assert.equal(cancelled.status, 200);
    const rows = await db
      .select({ type: notifications.type, data: notifications.data })
      .from(notifications)
      .where(eq(notifications.storeId, storeId));
    assert.deepEqual(
      rows.filter((row) => row.data.orderId === orderId).map((row) => row.type),
      ["order_new"],
    );
  });
});
