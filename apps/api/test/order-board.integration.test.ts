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
const { orders } = await import("../src/db/schema/orders.ts");

const origin = "http://localhost:3001";
const password = "test-password-1";

const ready = await pool
  .query('select archived_at from "orders" limit 1')
  .then(() => true)
  .catch(() => false);

describe("order board", {
  skip: ready ? false : "order archive migration is not applied",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const categoryId = randomUUID();
  const storeId = randomUUID();
  const userIds: string[] = [];
  let ownerCookie = "";
  let strangerCookie = "";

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

  function order(customerId: string, contactName: string, status: string) {
    return {
      id: randomUUID(),
      storeId,
      customerId,
      status: status as "pending",
      currency: "NIO" as const,
      subtotal: 10,
      fulfillment: "pickup" as const,
      contactName,
      contactPhone: "8888 0000",
      idempotencyKey: randomUUID(),
    };
  }

  before(async () => {
    const owner = await signUp("owner", ROLES.BUSINESS_OWNER);
    const stranger = await signUp("stranger", ROLES.BUSINESS_OWNER);
    const customer = await signUp("cliente", ROLES.CUSTOMER);
    ownerCookie = owner.cookie;
    strangerCookie = stranger.cookie;
    await db
      .insert(categories)
      .values({ id: categoryId, name: `Board ${stamp}` });
    await db.insert(stores).values({
      id: storeId,
      name: `Board ${stamp}`,
      slug: `board-${stamp}`,
      email: `board-${stamp}@chatel.test`,
      categoryId,
      ownerUserId: owner.id,
      status: "ACTIVE",
    });
    await db
      .insert(orders)
      .values([
        order(customer.id, "María López", "completed"),
        order(customer.id, "100% Pedro", "completed"),
        order(customer.id, "María López", "pending"),
      ]);
  });

  after(async () => {
    await db.delete(orders).where(eq(orders.storeId, storeId));
    await db.delete(stores).where(eq(stores.id, storeId));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.delete(user).where(inArray(user.id, userIds));
  });

  async function list(query: string, cookie = ownerCookie) {
    const response = await app.request(
      `/api/orders/stores/${storeId}?${query}`,
      { headers: { origin, cookie } },
    );
    return {
      status: response.status,
      body: (await response.json()) as {
        data: { total: number; items: { contactName: string }[] };
      },
    };
  }

  it("finds orders by client name and escapes wildcards", async () => {
    assert.equal((await list("q=mar%C3%ADa")).body.data.total, 2);
    assert.equal((await list("q=cliente")).body.data.total, 3);
    assert.equal((await list("q=%25")).body.data.total, 1);
    assert.equal((await list("q=nadie")).body.data.total, 0);
  });

  it("keeps the history of status changes", async () => {
    const [pending] = await db
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.storeId, storeId), eq(orders.status, "pending")));
    assert.ok(pending);
    const move = (status: string) =>
      app.request(`/api/orders/${pending.id}/status`, {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          origin,
          cookie: ownerCookie,
        },
        body: JSON.stringify({ status }),
      });
    assert.equal((await move("accepted")).status, 200);
    const response = await move("ready");
    const { data } = (await response.json()) as {
      data: { statusHistory: { status: string; at: string }[] };
    };
    // Seeded without history: the pending step is rebuilt, then both moves.
    assert.deepEqual(
      data.statusHistory.map((step) => step.status),
      ["pending", "accepted", "ready"],
    );
    assert.ok(
      data.statusHistory.every((step) => !Number.isNaN(Date.parse(step.at))),
    );
    await db
      .update(orders)
      .set({ status: "pending" })
      .where(eq(orders.id, pending.id));
  });

  it("archives completed orders only, for the owner only", async () => {
    const denied = await app.request(
      `/api/orders/stores/${storeId}/archive-completed`,
      { method: "POST", headers: { origin, cookie: strangerCookie } },
    );
    assert.equal(denied.status, 403);

    const response = await app.request(
      `/api/orders/stores/${storeId}/archive-completed`,
      { method: "POST", headers: { origin, cookie: ownerCookie } },
    );
    assert.equal(response.status, 200);
    const { data } = (await response.json()) as { data: { archived: number } };
    assert.equal(data.archived, 2);

    assert.equal((await list("")).body.data.total, 1);
    assert.equal((await list("archived=true")).body.data.total, 3);
    assert.equal((await list("status=completed")).body.data.total, 0);
  });
});
