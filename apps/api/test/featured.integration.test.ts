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

const ready = await pool
  .query('select avg_rating from "product" limit 1')
  .then(() => true)
  .catch(() => false);

describe("featured", { skip: ready ? false : "not migrated" }, () => {
  const stamp = randomUUID().slice(0, 8);
  const categoryId = randomUUID();
  const ids = {
    top: randomUUID(),
    mid: randomUUID(),
    draft: randomUUID(),
  };
  const productIds = {
    best: randomUUID(),
    worse: randomUUID(),
    hidden: randomUUID(),
  };
  let ownerId = "";

  before(async () => {
    const owner = await auth.api.createUser({
      body: {
        email: `feat-${stamp}@chatel.test`,
        password: "test-password-1",
        name: "Owner",
        role: ROLES.BUSINESS_OWNER,
      },
    });
    ownerId = owner.user.id;
    await db
      .insert(categories)
      .values({ id: categoryId, name: `Feat ${stamp}` });
    const store = (
      id: string,
      name: string,
      rating: number | null,
      count: number,
      status: "ACTIVE" | "DRAFT",
    ) => ({
      id,
      name: `${name} ${stamp}`,
      slug: `${name}-${stamp}`,
      email: `${name}-${stamp}@chatel.test`,
      categoryId,
      ownerUserId: ownerId,
      status,
      avgRating: rating,
      reviewCount: count,
    });
    await db
      .insert(stores)
      .values([
        store(ids.top, "top", 5, 40, "ACTIVE"),
        store(ids.mid, "mid", 4.5, 10, "ACTIVE"),
        { ...store(ids.draft, "gone", 5, 99, "ACTIVE"), deletedAt: new Date() },
      ]);
    const product = (
      id: string,
      storeId: string,
      rating: number,
      status: "ACTIVE" | "DRAFT",
    ) => ({
      id,
      storeId,
      name: `P ${id.slice(0, 4)}`,
      price: 10,
      currency: "NIO" as const,
      status,
      avgRating: rating,
      reviewCount: 3,
    });
    await db
      .insert(products)
      .values([
        product(productIds.best, ids.top, 4.9, "ACTIVE"),
        product(productIds.worse, ids.mid, 3.1, "ACTIVE"),
        product(productIds.hidden, ids.top, 5, "DRAFT"),
      ]);
  });

  after(async () => {
    await db.delete(orders).where(eq(orders.customerId, ownerId));
    await db
      .delete(products)
      .where(inArray(products.storeId, Object.values(ids)));
    await db.delete(stores).where(inArray(stores.id, Object.values(ids)));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.delete(user).where(eq(user.id, ownerId));
  });

  it("lists stores best reviewed first, hiding deleted ones, at most the limit", async () => {
    const response = await app.request("/api/featured/stores?limit=10");
    assert.equal(response.status, 200);
    const { data } = (await response.json()) as {
      data: { items: { id: string; avgRating: number | null }[] };
    };
    assert.ok(data.items.length <= 10);
    const mine = data.items.filter((item) =>
      Object.values(ids).includes(item.id),
    );
    assert.deepEqual(
      mine.map((item) => item.id),
      [ids.top, ids.mid],
    );
    const ratings = data.items.map((item) => item.avgRating ?? -1);
    assert.deepEqual(
      ratings,
      [...ratings].sort((a, b) => b - a),
    );
    assert.equal(
      (await app.request("/api/featured/stores?limit=11")).status,
      400,
    );
  });

  it("lists active products best rated first, hiding drafts", async () => {
    const response = await app.request("/api/featured/products");
    const { data } = (await response.json()) as {
      data: { items: { id: string; store: { slug: string } }[] };
    };
    assert.ok(data.items.length <= 20);
    const mine = data.items.filter((item) =>
      Object.values(productIds).includes(item.id),
    );
    assert.deepEqual(
      mine.map((item) => item.id),
      [productIds.best, productIds.worse],
    );
  });

  it("ranks best sellers by units, counting only orders the store took on", async () => {
    // Large quantities, so other data in the database can't outrank these.
    const sale = async (
      storeId: string,
      productId: string,
      lines: number,
      status: "pending" | "completed" | "cancelled",
    ) => {
      const orderId = randomUUID();
      await db.insert(orders).values({
        id: orderId,
        storeId,
        customerId: ownerId,
        status,
        currency: "NIO",
        subtotal: 10,
        fulfillment: "pickup",
        contactName: "Buyer",
        contactPhone: "88888888",
        idempotencyKey: orderId,
      });
      await db.insert(orderItems).values(
        Array.from({ length: lines }, (_, position) => ({
          id: randomUUID(),
          orderId,
          productId,
          position,
          name: "P",
          unitPrice: 10,
          quantity: 99,
          lineTotal: 990,
        })),
      );
    };
    await sale(ids.mid, productIds.worse, 10, "completed");
    await sale(ids.top, productIds.best, 5, "completed");
    await sale(ids.top, productIds.best, 10, "pending");
    await sale(ids.top, productIds.best, 10, "cancelled");
    await sale(ids.top, productIds.hidden, 20, "completed");

    const response = await app.request("/api/featured/best-sellers");
    assert.equal(response.status, 200);
    const { data } = (await response.json()) as {
      data: { items: { id: string }[] };
    };
    assert.ok(data.items.length <= 10);
    assert.deepEqual(
      data.items
        .map((item) => item.id)
        .filter((id) => Object.values(productIds).includes(id)),
      [productIds.worse, productIds.best],
    );
    assert.equal(
      (await app.request("/api/featured/best-sellers?limit=11")).status,
      400,
    );
  });
});
