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
const { orderItems, orders } = await import("../src/db/schema/orders.ts");
const { productSearch } = await import("../src/db/schema/search.ts");

const origin = "http://localhost:3001";
const password = "test-password-1";

const ready = await pool
  .query('select delivery_fee from "orders" limit 1')
  .then(() => true)
  .catch(() => false);

type OrderBody = {
  id: string;
  status: string;
  subtotal: number;
  deliveryFee: number;
  adjustment: number;
  adjustmentNote: string | null;
  total: number;
};

describe("order stock and final price", {
  skip: ready ? false : "order pricing columns are not migrated",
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
    const ownerEmail = `own-sp-${stamp}@chatel.test`;
    const owner = await auth.api.createUser({
      body: {
        email: ownerEmail,
        password,
        name: "Owner",
        role: ROLES.BUSINESS_OWNER,
      },
    });
    const customerEmail = `cust-sp-${stamp}@chatel.test`;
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
      .values({ id: categoryId, name: `Stock ${stamp}` });
    await db.insert(stores).values({
      id: storeId,
      name: `Stock ${stamp}`,
      slug: `stock-${stamp}`,
      email: `stock-${stamp}@chatel.test`,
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

  function place(items: { productId: string; quantity: number }[]) {
    keyCount += 1;
    return app.request("/api/orders", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin,
        cookie: customerCookie,
        "idempotency-key": `key-sp-${stamp}-${keyCount}`,
      },
      body: JSON.stringify({
        storeId,
        items,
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

  async function stockOf(productId: string) {
    const [row] = await db
      .select({ stock: products.stock })
      .from(products)
      .where(eq(products.id, productId));
    return row?.stock;
  }

  async function publicSoldOut(productId: string) {
    const response = await app.request(`/api/catalog/products/${productId}`);
    const { data } = (await response.json()) as { data: { soldOut: boolean } };
    const [row] = await db
      .select({ soldOut: productSearch.soldOut })
      .from(productSearch)
      .where(eq(productSearch.productId, productId));
    return { page: data.soldOut, search: row?.soldOut };
  }

  it("takes stock when ordering and never sells more than there is", async () => {
    // Three customers race for 2 units each of 5 in stock: two win.
    const responses = await Promise.all([
      place([{ productId: trackedId, quantity: 2 }]),
      place([{ productId: trackedId, quantity: 2 }]),
      place([{ productId: trackedId, quantity: 2 }]),
    ]);
    const statuses = responses.map((response) => response.status).sort();
    assert.deepEqual(statuses, [201, 201, 409]);
    const rejected = responses.find((response) => response.status === 409);
    const body = (await rejected?.json()) as {
      error: { code: string; details: { items: { available: number }[] } };
    };
    assert.equal(body.error.code, "OUT_OF_STOCK");
    assert.equal(body.error.details.items[0]?.available, 1);
    assert.equal(await stockOf(trackedId), 1);
    assert.deepEqual(await publicSoldOut(trackedId), {
      page: false,
      search: false,
    });
  });

  it("leaves untracked stock alone and shows sold out at zero", async () => {
    const response = await place([
      { productId: trackedId, quantity: 1 },
      { productId: untrackedId, quantity: 4 },
    ]);
    assert.equal(response.status, 201);
    assert.equal(await stockOf(trackedId), 0);
    assert.equal(await stockOf(untrackedId), null);
    assert.deepEqual(await publicSoldOut(trackedId), {
      page: true,
      search: true,
    });
    assert.deepEqual(await publicSoldOut(untrackedId), {
      page: false,
      search: false,
    });

    const catalog = await app.request(
      `/api/stores/${storeId}/catalog/products?pageSize=10`,
    );
    assert.equal(catalog.status, 200);
    const { data } = (await catalog.json()) as {
      data: { items: { id: string; soldOut: boolean }[] };
    };
    const soldOutIds = data.items
      .filter((item) => item.soldOut)
      .map((item) => item.id);
    assert.deepEqual(soldOutIds, [trackedId]);

    const soldOut = await place([{ productId: trackedId, quantity: 1 }]);
    assert.equal(soldOut.status, 409);
    const body = (await soldOut.json()) as { error: { message: string } };
    assert.equal(body.error.message, "Algunos productos están agotados.");
  });

  it("gives stock back once when an order is cancelled or rejected", async () => {
    await db
      .update(products)
      .set({ stock: 10 })
      .where(eq(products.id, trackedId));
    const first = (await (
      await place([{ productId: trackedId, quantity: 3 }])
    ).json()) as { data: OrderBody };
    const second = (await (
      await place([{ productId: trackedId, quantity: 4 }])
    ).json()) as { data: OrderBody };
    assert.equal(await stockOf(trackedId), 3);

    const cancelled = await patch(customerCookie, first.data.id, "status", {
      status: "cancelled",
    });
    assert.equal(cancelled.status, 200);
    assert.equal(await stockOf(trackedId), 6);
    // Repeating the same move changes nothing.
    await patch(customerCookie, first.data.id, "status", {
      status: "cancelled",
    });
    assert.equal(await stockOf(trackedId), 6);

    const rejected = await patch(ownerCookie, second.data.id, "status", {
      status: "rejected",
    });
    assert.equal(rejected.status, 200);
    assert.equal(await stockOf(trackedId), 10);
    const lines = await db
      .select({ reserved: orderItems.reservedQuantity })
      .from(orderItems)
      .where(inArray(orderItems.orderId, [first.data.id, second.data.id]));
    assert.ok(lines.every((line) => line.reserved === 0));
  });

  it("lets the store set the final total before accepting", async () => {
    const placed = (await (
      await place([{ productId: untrackedId, quantity: 2 }])
    ).json()) as { data: OrderBody };
    assert.equal(placed.data.subtotal, 40);
    assert.equal(placed.data.deliveryFee, 0);
    assert.equal(placed.data.total, 40);

    const byCustomer = await patch(customerCookie, placed.data.id, "pricing", {
      deliveryFee: 0,
      adjustment: -40,
      adjustmentNote: "gratis",
    });
    assert.equal(byCustomer.status, 403);

    const noNote = await patch(ownerCookie, placed.data.id, "pricing", {
      deliveryFee: 50,
      adjustment: -5,
    });
    assert.equal(noNote.status, 400);

    const negative = await patch(ownerCookie, placed.data.id, "pricing", {
      deliveryFee: 0,
      adjustment: -41,
      adjustmentNote: "Descuento",
    });
    assert.equal(negative.status, 400);

    const priced = await patch(ownerCookie, placed.data.id, "pricing", {
      deliveryFee: 50.5,
      adjustment: -5.25,
      adjustmentNote: "Descuento de cliente frecuente",
    });
    assert.equal(priced.status, 200);
    const { data } = (await priced.json()) as { data: OrderBody };
    assert.equal(data.deliveryFee, 50.5);
    assert.equal(data.adjustment, -5.25);
    assert.equal(data.adjustmentNote, "Descuento de cliente frecuente");
    assert.equal(data.total, 85.25);

    const seen = await app.request(`/api/orders/${placed.data.id}`, {
      headers: { origin, cookie: customerCookie },
    });
    const forCustomer = (await seen.json()) as { data: OrderBody };
    assert.equal(forCustomer.data.total, 85.25);

    const accepted = await patch(ownerCookie, placed.data.id, "status", {
      status: "accepted",
    });
    assert.equal(accepted.status, 200);
    const late = await patch(ownerCookie, placed.data.id, "pricing", {
      deliveryFee: 10,
      adjustment: 0,
    });
    assert.equal(late.status, 409);
  });
});
