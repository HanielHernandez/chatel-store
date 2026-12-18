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
  .query('select payment_method from "orders" limit 1')
  .then(() => true)
  .catch(() => false);

describe("order payment method and delivery fee", {
  skip: ready ? false : "not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const categoryId = randomUUID();
  const storeId = randomUUID();
  const productId = randomUUID();
  const userIds: string[] = [];
  let customerCookie = "";
  let ownerCookie = "";

  async function account(
    prefix: string,
    role: typeof ROLES.CUSTOMER | typeof ROLES.BUSINESS_OWNER,
  ) {
    const email = `${prefix}-${stamp}@chatel.test`;
    const created = await auth.api.createUser({
      body: { email, password, name: "Ana", role },
    });
    userIds.push(created.user.id);
    const response = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
    });
    const cookie = response.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
    return { id: created.user.id, cookie };
  }

  before(async () => {
    const owner = await account("own-pay", ROLES.BUSINESS_OWNER);
    ownerCookie = owner.cookie;
    customerCookie = (await account("cus-pay", ROLES.CUSTOMER)).cookie;
    await db
      .insert(categories)
      .values({ id: categoryId, name: `Pay ${stamp}` });
    await db.insert(stores).values({
      id: storeId,
      name: `Pay ${stamp}`,
      slug: `pay-${stamp}`,
      email: `pay-${stamp}@chatel.test`,
      categoryId,
      ownerUserId: owner.id,
      status: "ACTIVE",
    });
    await db.insert(products).values({
      id: productId,
      storeId,
      name: "Queso",
      price: 100,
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

  const send = (path: string, method: string, cookie: string, body: object) =>
    app.request(path, {
      method,
      headers: {
        "content-type": "application/json",
        origin,
        cookie,
        "idempotency-key": randomUUID(),
      },
      body: JSON.stringify(body),
    });

  const place = (fulfillment: "pickup" | "delivery", paymentMethod: string) =>
    send("/api/orders", "POST", customerCookie, {
      storeId,
      items: [{ productId, quantity: 1 }],
      fulfillment,
      paymentMethod,
      deliveryAddress: "Del parque 2c al sur",
      contactPhone: "8888 8888",
    });

  it("saves the store's methods and adds its fee to deliveries only", async () => {
    const saved = await send(`/api/stores/${storeId}`, "PATCH", ownerCookie, {
      acceptsCash: false,
      transferBanks: ["Banpro", "Banpro"],
      deliveryFee: 50.5,
    });
    assert.equal(saved.status, 200);
    const store = (await saved.json()) as {
      data: { transferBanks: string[]; deliveryFee: number };
    };
    assert.deepEqual(store.data.transferBanks, ["Banpro"]);
    assert.equal(store.data.deliveryFee, 50.5);

    for (const [fulfillment, fee] of [
      ["delivery", 50.5],
      ["pickup", 0],
    ] as const) {
      const response = await place(fulfillment, "transfer");
      assert.equal(response.status, 201);
      const { data } = (await response.json()) as {
        data: { deliveryFee: number; total: number; paymentMethod: string };
      };
      assert.equal(data.deliveryFee, fee);
      assert.equal(data.total, 100 + fee);
      assert.equal(data.paymentMethod, "transfer");
    }
  });

  it("rejects a method the store does not take, and taking none", async () => {
    assert.equal((await place("pickup", "cash")).status, 409);
    const none = await send(`/api/stores/${storeId}`, "PATCH", ownerCookie, {
      acceptsTransfer: false,
    });
    assert.equal(none.status, 400);
  });
});
