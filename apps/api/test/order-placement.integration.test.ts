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

const origin = "http://localhost:3001";
const password = "test-password-1";

const ready = await pool
  .query('select 1 from "orders" limit 1')
  .then(() => true)
  .catch(() => false);

describe("order placement", {
  skip: ready ? false : "order tables are not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const categoryId = randomUUID();
  const storeId = randomUUID();
  const productId = randomUUID();
  const userIds: string[] = [];
  let ownerId = "";
  let cookie = "";

  before(async () => {
    const owner = await auth.api.createUser({
      body: {
        email: `own-${stamp}@chatel.test`,
        password,
        name: "Owner",
        role: ROLES.BUSINESS_OWNER,
      },
    });
    ownerId = owner.user.id;
    const email = `cust-${stamp}@chatel.test`;
    const customer = await auth.api.createUser({
      body: { email, password, name: "Ana Cliente", role: ROLES.CUSTOMER },
    });
    userIds.push(ownerId, customer.user.id);
    const signIn = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
    });
    cookie = signIn.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
    await db
      .insert(categories)
      .values({ id: categoryId, name: `Orders ${stamp}` });
    await db.insert(stores).values({
      id: storeId,
      name: `Orders ${stamp}`,
      slug: `orders-${stamp}`,
      email: `orders-${stamp}@chatel.test`,
      whatsapp: "8888 7777",
      categoryId,
      ownerUserId: ownerId,
      status: "ACTIVE",
    });
    await db.insert(products).values({
      id: productId,
      storeId,
      name: "Café",
      price: 10.1,
      currency: "NIO",
      status: "ACTIVE",
    });
  });

  after(async () => {
    await db.delete(orders).where(eq(orders.storeId, storeId));
    await db.delete(products).where(eq(products.storeId, storeId));
    await db.delete(stores).where(eq(stores.id, storeId));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.delete(user).where(inArray(user.id, userIds));
  });

  function place(key: string) {
    return app.request("/api/orders", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin,
        cookie,
        "idempotency-key": key,
      },
      body: JSON.stringify({
        storeId,
        items: [{ productId, quantity: 3 }],
        fulfillment: "pickup",
        contactPhone: "8888 8888",
      }),
    });
  }

  it("saves a pending order using the account name", async () => {
    const key = `key-${stamp}-1`;
    const response = await place(key);
    assert.equal(response.status, 201);
    const { data } = (await response.json()) as {
      data: {
        id: string;
        status: string;
        contactName: string;
        subtotal: number;
        store: { whatsapp: string | null };
      };
    };
    assert.equal(data.status, "pending");
    // The buyer's "Enviar pedido por WhatsApp" link needs the number.
    assert.equal(data.store.whatsapp, "8888 7777");
    assert.equal(data.contactName, "Ana Cliente");
    assert.equal(data.subtotal, 30.3);

    const again = await place(key);
    assert.equal(again.status, 200);
    const repeated = (await again.json()) as { data: { id: string } };
    assert.equal(repeated.data.id, data.id);
  });

  it("requires signing in", async () => {
    const response = await app.request("/api/orders", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin,
        "idempotency-key": `key-${stamp}-2`,
      },
      body: "{}",
    });
    assert.equal(response.status, 401);
  });
});
