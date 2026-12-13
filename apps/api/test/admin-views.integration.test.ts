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
  .query('select archived_at from "orders" limit 1')
  .then(() => true)
  .catch(() => false);

type ListBody = {
  data: { total: number; items: Record<string, unknown>[] };
};

describe("admin views", {
  skip: ready ? false : "database is not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const categoryId = randomUUID();
  const storeIds: [string, string] = [randomUUID(), randomUUID()];
  const userIds: string[] = [];
  const cookies = { superAdmin: "", admin: "", owner: "" };

  async function signUp(name: string, role: string) {
    const email = `${name}-${stamp}@chatel.test`;
    const created = await auth.api.createUser({
      body: { email, password, name, role: role as never },
    });
    userIds.push(created.user.id);
    const signIn = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
    });
    const cookie = signIn.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
    return { id: created.user.id, cookie };
  }

  async function get(path: string, cookie: string) {
    const response = await app.request(path, { headers: { cookie, origin } });
    return {
      status: response.status,
      body: (await response.json()) as ListBody,
    };
  }

  before(async () => {
    const superAdmin = await signUp("super", ROLES.SUPER_ADMIN);
    const admin = await signUp("admin", ROLES.ADMIN);
    const owner = await signUp("owner", ROLES.BUSINESS_OWNER);
    cookies.superAdmin = superAdmin.cookie;
    cookies.admin = admin.cookie;
    cookies.owner = owner.cookie;

    await db.insert(categories).values({ id: categoryId, name: `C ${stamp}` });
    await db.insert(stores).values(
      storeIds.map((id, index) => ({
        id,
        name: `Store ${index} ${stamp}`,
        slug: `store-${index}-${stamp}`,
        email: `store-${index}-${stamp}@chatel.test`,
        categoryId,
        ownerUserId: owner.id,
      })),
    );
    await db.insert(products).values(
      storeIds.map((storeId) => ({
        id: randomUUID(),
        storeId,
        name: `Product ${stamp}`,
      })),
    );
    await db.insert(orders).values(
      storeIds.map((storeId) => ({
        id: randomUUID(),
        storeId,
        customerId: owner.id,
        currency: "NIO" as const,
        subtotal: 10,
        fulfillment: "pickup" as const,
        contactName: `Client ${stamp}`,
        contactPhone: "88888888",
        idempotencyKey: randomUUID(),
      })),
    );
  });

  after(async () => {
    await db.delete(orders).where(inArray(orders.storeId, storeIds));
    await db.delete(products).where(inArray(products.storeId, storeIds));
    await db.delete(stores).where(inArray(stores.id, storeIds));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.delete(user).where(inArray(user.id, userIds));
  });

  for (const [name, path] of [
    ["products", `/api/products?q=${stamp}`],
    ["orders", `/api/orders/admin?q=Client%20${stamp}`],
  ] as const) {
    it(`lists ${name} of every store, or of one, for admins only`, async () => {
      for (const cookie of [cookies.admin, cookies.superAdmin]) {
        const all = await get(path, cookie);
        assert.equal(all.status, 200);
        assert.equal(all.body.data.total, 2);
      }
      const one = await get(`${path}&storeId=${storeIds[0]}`, cookies.admin);
      assert.equal(one.body.data.total, 1);

      assert.equal((await get(path, cookies.owner)).status, 403);
      assert.equal((await get(path, "")).status, 401);
    });
  }

  it("lists users for super admins only", async () => {
    const path = `/api/users?q=owner-${stamp}`;
    const found = await get(path, cookies.superAdmin);
    assert.equal(found.status, 200);
    assert.equal(found.body.data.total, 1);
    const [account] = found.body.data.items;
    assert.equal((account?.stores as unknown[] | undefined)?.length, 2);

    const none = await get(`${path}&role=CUSTOMER`, cookies.superAdmin);
    assert.equal(none.body.data.total, 0);

    assert.equal((await get(path, cookies.admin)).status, 403);
    assert.equal((await get(path, cookies.owner)).status, 403);
    assert.equal((await get(path, "")).status, 401);
  });
});

describe("store publishing and suspension", {
  skip: ready ? false : "database is not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const categoryId = randomUUID();
  const storeId = randomUUID();
  const productId = randomUUID();
  const slug = `approval-${stamp}`;
  const userIds: string[] = [];
  let admin = "";
  let owner = "";

  async function call(
    method: string,
    path: string,
    cookie = "",
    body?: object,
  ) {
    const response = await app.request(path, {
      method,
      headers: { cookie, origin, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    return {
      status: response.status,
      body: (await response.json()) as {
        data?: { total?: number; status?: string };
        error?: { code: string; details?: { reason?: string } };
      },
    };
  }

  before(async () => {
    for (const [name, role] of [
      ["boss", ROLES.ADMIN],
      ["seller", ROLES.BUSINESS_OWNER],
    ] as const) {
      const email = `${name}-${stamp}@chatel.test`;
      const created = await auth.api.createUser({
        body: { email, password, name, role: role as never },
      });
      userIds.push(created.user.id);
      const signIn = await app.request("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin },
        body: JSON.stringify({ email, password }),
      });
      const cookie = signIn.headers
        .getSetCookie()
        .map((value) => value.split(";")[0])
        .join("; ");
      if (role === ROLES.ADMIN) {
        admin = cookie;
      } else {
        owner = cookie;
      }
    }
    await db.insert(categories).values({ id: categoryId, name: `S ${stamp}` });
    await db.insert(stores).values({
      id: storeId,
      name: `Approval ${stamp}`,
      slug,
      email: `approval-${stamp}@chatel.test`,
      categoryId,
      ownerUserId: userIds[1] as string,
    });
    await db.insert(products).values({
      id: productId,
      storeId,
      name: `Zanahoria${stamp}`,
      price: 10,
      currency: "NIO",
      status: "ACTIVE",
    });
  });

  after(async () => {
    await db.delete(products).where(eq(products.storeId, storeId));
    await db.delete(stores).where(eq(stores.id, storeId));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.delete(user).where(inArray(user.id, userIds));
    await pool.end();
  });

  async function isPublic() {
    const page = await call("GET", `/api/stores/slug/${slug}`);
    const product = await call("GET", `/api/catalog/products/${productId}`);
    const search = await call(
      "GET",
      `/api/catalog/products?q=Zanahoria${stamp}`,
    );
    const catalog = await call(
      "GET",
      `/api/stores/${storeId}/catalog/products`,
    );
    return [
      page.status,
      product.status,
      search.body.data?.total,
      catalog.status,
    ];
  }

  it("hides a draft store until its owner publishes it", async () => {
    assert.deepEqual(await isPublic(), [404, 404, 0, 404]);

    const path = `/api/stores/${storeId}/status`;
    const anonymous = await call("PATCH", path, "", { status: "ACTIVE" });
    assert.equal(anonymous.status, 401);
    const sneaky = await call("PATCH", `/api/stores/${storeId}`, owner, {
      status: "ACTIVE",
    });
    assert.equal(sneaky.status, 400);

    await db
      .update(products)
      .set({ status: "DRAFT" })
      .where(eq(products.id, productId));
    const empty = await call("PATCH", path, owner, { status: "ACTIVE" });
    assert.equal(empty.status, 409);
    assert.equal(empty.body.error?.code, "STORE_HAS_NO_PRODUCTS");
    await db
      .update(products)
      .set({ status: "ACTIVE" })
      .where(eq(products.id, productId));

    const published = await call("PATCH", path, owner, { status: "ACTIVE" });
    assert.equal(published.body.data?.status, "ACTIVE");
    assert.deepEqual(await isPublic(), [200, 200, 1, 200]);
  });

  it("suspends a store with a public reason, and reactivates it", async () => {
    const path = `/api/stores/${storeId}/status`;
    const noReason = await call("PATCH", path, admin, { status: "SUSPENDED" });
    assert.equal(noReason.status, 400);

    await call("PATCH", path, admin, {
      status: "SUSPENDED",
      reason: "Fotos engañosas",
    });
    assert.deepEqual(await isPublic(), [403, 404, 0, 404]);
    const selfService = await call("PATCH", path, owner, { status: "ACTIVE" });
    assert.equal(selfService.status, 403);
    const page = await call("GET", `/api/stores/slug/${slug}`);
    assert.equal(page.body.error?.code, "STORE_SUSPENDED");
    assert.equal(page.body.error?.details?.reason, "Fotos engañosas");

    await call("PATCH", path, admin, { status: "ACTIVE" });
    assert.deepEqual(await isPublic(), [200, 200, 1, 200]);
  });
});
