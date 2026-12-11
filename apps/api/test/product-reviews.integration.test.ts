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

const origin = "http://localhost:3001";
const password = "test-password-1";

async function databaseReady(): Promise<boolean> {
  try {
    await pool.query('select rating from "product_review" limit 1');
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

type ReviewPage = {
  data: {
    items: { rating: number; comment: string | null }[];
    total: number;
    avgRating: number | null;
    distribution: Record<string, number>;
  };
};

describe("product reviews", {
  skip: ready ? false : "review tables are not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const categoryId = randomUUID();
  const storeId = randomUUID();
  const productId = randomUUID();
  const otherProductId = randomUUID();
  const userIds: string[] = [];
  const owner = { id: "", cookie: "" };
  const buyers: { id: string; cookie: string }[] = [];
  const stranger = { id: "", cookie: "" };

  async function account(label: string) {
    const email = `${label}-${stamp}@chatel.test`;
    const created = await auth.api.createUser({
      body: { email, password, name: label, role: ROLES.CUSTOMER },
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

  async function order(
    customerId: string,
    status: "pending" | "completed",
    forProduct = productId,
  ) {
    const id = randomUUID();
    await db.insert(orders).values({
      id,
      storeId,
      customerId,
      status,
      currency: "NIO",
      subtotal: 100,
      fulfillment: "pickup",
      contactName: "Test",
      contactPhone: "88888888",
      idempotencyKey: randomUUID(),
    });
    await db.insert(orderItems).values({
      id: randomUUID(),
      orderId: id,
      productId: forProduct,
      position: 0,
      name: "Café",
      unitPrice: 100,
      quantity: 1,
      lineTotal: 100,
    });
  }

  function put(cookie: string, rating: number, comment?: string) {
    return app.request(`/api/catalog/products/${productId}/reviews/me`, {
      method: "PUT",
      headers: { "content-type": "application/json", origin, cookie },
      body: JSON.stringify({ rating, ...(comment ? { comment } : {}) }),
    });
  }

  async function listed(query = "") {
    const response = await app.request(
      `/api/catalog/products/${productId}/reviews${query}`,
    );
    assert.equal(response.status, 200);
    return (await response.json()) as ReviewPage;
  }

  before(async () => {
    Object.assign(stranger, await account("stranger"));
    for (const label of ["buyer-a", "buyer-b", "buyer-c"]) {
      buyers.push(await account(label));
    }
    owner.id = buyers[0]?.id ?? "";
    await db
      .insert(categories)
      .values({ id: categoryId, name: `Reviews ${stamp}` });
    await db.insert(stores).values({
      id: storeId,
      name: `Reviews ${stamp}`,
      slug: `reviews-${stamp}`,
      email: `reviews-${stamp}@chatel.test`,
      categoryId,
      ownerUserId: owner.id,
      status: "ACTIVE",
    });
    await db.insert(products).values(
      [productId, otherProductId].map((id) => ({
        id,
        storeId,
        name: "Café",
        price: 100,
        currency: "NIO" as const,
        status: "ACTIVE" as const,
      })),
    );
    await order(buyers[0]?.id ?? "", "completed");
    await order(buyers[1]?.id ?? "", "completed");
    await order(buyers[2]?.id ?? "", "pending");
    // A completed order of a different product does not count.
    await order(stranger.id, "completed", otherProductId);
  });

  after(async () => {
    await db.delete(orders).where(eq(orders.storeId, storeId));
    await db.delete(products).where(eq(products.storeId, storeId));
    await db.delete(stores).where(eq(stores.id, storeId));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.delete(user).where(inArray(user.id, userIds));
  });

  it("requires signing in to review", async () => {
    const response = await app.request(
      `/api/catalog/products/${productId}/reviews/me`,
      {
        method: "PUT",
        headers: { "content-type": "application/json", origin },
        body: JSON.stringify({ rating: 5 }),
      },
    );
    assert.equal(response.status, 401);
  });

  it("rejects a review without a completed order of the product", async () => {
    for (const person of [stranger, buyers[2]]) {
      const response = await put(person?.cookie ?? "", 5, "Rico");
      assert.equal(response.status, 403);
      const body = (await response.json()) as { error: { code: string } };
      assert.equal(body.error.code, "ORDER_REQUIRED");
    }

    const check = await app.request(
      `/api/catalog/products/${productId}/reviews/me`,
      { headers: { origin, cookie: stranger.cookie } },
    );
    const eligibility = (await check.json()) as {
      data: { canReview: boolean; reason: string };
    };
    assert.equal(eligibility.data.canReview, false);
    assert.equal(eligibility.data.reason, "ORDER_REQUIRED");
  });

  it("validates the rating", async () => {
    for (const rating of [0, 6, 2.5]) {
      const response = await put(buyers[0]?.cookie ?? "", rating);
      assert.equal(response.status, 400);
    }
  });

  it("saves reviews and recalculates product and store averages", async () => {
    const first = await put(buyers[0]?.cookie ?? "", 5, "Excelente");
    assert.equal(first.status, 201);
    const second = await put(buyers[1]?.cookie ?? "", 2, "Regular");
    assert.equal(second.status, 201);

    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, productId));
    assert.equal(product?.avgRating, 3.5);
    assert.equal(product?.reviewCount, 2);
    const [store] = await db
      .select()
      .from(stores)
      .where(eq(stores.id, storeId));
    assert.equal(store?.avgRating, 3.5);
    assert.equal(store?.reviewCount, 2);
  });

  it("edits an existing review instead of adding another", async () => {
    const response = await put(buyers[1]?.cookie ?? "", 4, "Mejoró");
    assert.equal(response.status, 200);

    const page = await listed();
    assert.equal(page.data.total, 2);
    assert.equal(page.data.avgRating, 4.5);
    assert.deepEqual(page.data.distribution, {
      "1": 0,
      "2": 0,
      "3": 0,
      "4": 1,
      "5": 1,
    });
  });

  it("sorts and paginates reviews", async () => {
    const recent = await listed("?sort=recent");
    assert.equal(recent.data.items[0]?.rating, 4);

    const highest = await listed("?sort=highest");
    assert.deepEqual(
      highest.data.items.map((item) => item.rating),
      [5, 4],
    );
    const lowest = await listed("?sort=lowest");
    assert.deepEqual(
      lowest.data.items.map((item) => item.rating),
      [4, 5],
    );

    const second = await listed("?sort=highest&pageSize=1&page=2");
    assert.equal(second.data.items.length, 1);
    assert.equal(second.data.items[0]?.rating, 4);
    assert.equal(second.data.total, 2);
  });

  it("hides reviews of a product that is not public", async () => {
    await db
      .update(products)
      .set({ status: "ARCHIVED" })
      .where(eq(products.id, productId));
    const response = await app.request(
      `/api/catalog/products/${productId}/reviews`,
    );
    assert.equal(response.status, 404);
    await db
      .update(products)
      .set({ status: "ACTIVE" })
      .where(eq(products.id, productId));
  });
});
