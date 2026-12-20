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
const { categories, stores } = await import("../src/db/schema/catalog.ts");
const { featureFlags, storeFeatureFlags } = await import(
  "../src/db/schema/features.ts"
);
const { isFeatureEnabled } = await import(
  "../src/modules/feature-flags/service.ts"
);

const origin = "http://localhost:3001";
const password = "test-password-1";

const ready = await pool
  .query('select 1 from "feature_flag" limit 1')
  .then(() => true)
  .catch(() => false);

type Json = Record<string, unknown>;

describe("feature flags", {
  skip: ready ? false : "database is not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  const categoryId = randomUUID();
  const storeId = randomUUID();
  const otherStoreId = randomUUID();
  const cookies = { admin: "", superAdmin: "", owner: "", otherOwner: "" };
  let savedForAll = false;

  async function signUp(name: string, role: string) {
    const email = `ff-${name}-${stamp}@chatel.test`;
    const created = await auth.api.createUser({
      body: { email, password, name, role: role as never },
    });
    userIds.push(created.user.id);
    const signIn = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
    });
    return {
      id: created.user.id,
      cookie: signIn.headers
        .getSetCookie()
        .map((value) => value.split(";")[0])
        .join("; "),
    };
  }

  async function call(
    method: string,
    path: string,
    cookie = "",
    body?: unknown,
  ): Promise<{ status: number; data: Json; error?: Json }> {
    const response = await app.request(path, {
      method,
      headers: { cookie, origin, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const payload = (await response.json()) as { data: Json; error?: Json };
    return {
      status: response.status,
      data: payload.data,
      error: payload.error,
    };
  }

  before(async () => {
    const [flag] = await db
      .select()
      .from(featureFlags)
      .where(eq(featureFlags.key, "whatsapp"));
    savedForAll = flag?.enabledForAll ?? false;
    await db
      .update(featureFlags)
      .set({ enabledForAll: false })
      .where(eq(featureFlags.key, "whatsapp"));

    cookies.admin = (await signUp("admin", ROLES.ADMIN)).cookie;
    cookies.superAdmin = (await signUp("super", ROLES.SUPER_ADMIN)).cookie;
    const owner = await signUp("owner", ROLES.BUSINESS_OWNER);
    cookies.owner = owner.cookie;
    const other = await signUp("other", ROLES.BUSINESS_OWNER);
    cookies.otherOwner = other.cookie;
    await db.insert(categories).values({ id: categoryId, name: `FF ${stamp}` });
    await db.insert(stores).values([
      {
        id: storeId,
        name: `Tienda ${stamp}`,
        slug: `ff-${stamp}`,
        email: `ff-${stamp}@chatel.test`,
        categoryId,
        ownerUserId: owner.id,
        status: "ACTIVE",
      },
      {
        id: otherStoreId,
        name: `Otra ${stamp}`,
        slug: `ff-other-${stamp}`,
        email: `ff-other-${stamp}@chatel.test`,
        categoryId,
        ownerUserId: other.id,
        status: "ACTIVE",
      },
    ]);
  });

  after(async () => {
    await db
      .update(featureFlags)
      .set({ enabledForAll: savedForAll })
      .where(eq(featureFlags.key, "whatsapp"));
    await db.delete(stores).where(inArray(stores.id, [storeId, otherStoreId]));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.delete(user).where(inArray(user.id, userIds));
  });

  it("lets only admins and super admins manage flags", async () => {
    const owner = await call("GET", "/api/feature-flags", cookies.owner);
    assert.equal(owner.status, 403);
    const ownerSet = await call(
      "PUT",
      `/api/feature-flags/whatsapp/stores/${storeId}`,
      cookies.owner,
    );
    assert.equal(ownerSet.status, 403);
    assert.equal((await call("GET", "/api/feature-flags")).status, 401);

    for (const cookie of [cookies.admin, cookies.superAdmin]) {
      const list = await call("GET", "/api/feature-flags", cookie);
      assert.equal(list.status, 200);
      const flags = list.data as unknown as Json[];
      assert.ok(flags.some((flag) => flag.key === "whatsapp"));
    }
    const unknown = await call("GET", "/api/feature-flags/nope", cookies.admin);
    assert.equal(unknown.status, 400);
  });

  it("blocks WhatsApp for a store until it is enabled for it", async () => {
    const before = await call(
      "GET",
      `/api/whatsapp/stores/${storeId}/channel`,
      cookies.owner,
    );
    assert.equal(before.status, 403);
    assert.equal(before.error?.code, "FEATURE_DISABLED");
    // Admins can still prepare the store.
    const admin = await call(
      "GET",
      `/api/whatsapp/stores/${storeId}/channel`,
      cookies.admin,
    );
    assert.equal(admin.status, 200);

    const enabled = await call(
      "PUT",
      `/api/feature-flags/whatsapp/stores/${storeId}`,
      cookies.admin,
    );
    assert.equal(enabled.status, 200);
    const stores = enabled.data.stores as Json[];
    assert.deepEqual(
      stores.map((store) => store.id),
      [storeId],
    );

    const after = await call(
      "GET",
      `/api/whatsapp/stores/${storeId}/channel`,
      cookies.owner,
    );
    assert.equal(after.status, 200);
    assert.equal(await isFeatureEnabled("whatsapp", storeId), true);
    assert.equal(await isFeatureEnabled("whatsapp", otherStoreId), false);

    const mine = await call("GET", "/api/feature-flags/mine", cookies.owner);
    assert.deepEqual(mine.data, [{ storeId, features: ["whatsapp"] }]);
    const other = await call(
      "GET",
      `/api/feature-flags/stores/${otherStoreId}`,
      cookies.otherOwner,
    );
    assert.deepEqual(other.data, { storeId: otherStoreId, features: [] });
    // Another owner's store is not found.
    const foreign = await call(
      "GET",
      `/api/feature-flags/stores/${storeId}`,
      cookies.otherOwner,
    );
    assert.equal(foreign.status, 404);
  });

  it("turns a flag on for every store and back off", async () => {
    const on = await call(
      "PATCH",
      "/api/feature-flags/whatsapp",
      cookies.superAdmin,
      {
        enabledForAll: true,
      },
    );
    assert.equal(on.status, 200);
    assert.equal(on.data.enabledForAll, true);
    assert.equal(await isFeatureEnabled("whatsapp", otherStoreId), true);
    const otherChannel = await call(
      "GET",
      `/api/whatsapp/stores/${otherStoreId}/channel`,
      cookies.otherOwner,
    );
    assert.equal(otherChannel.status, 200);

    await call("PATCH", "/api/feature-flags/whatsapp", cookies.admin, {
      enabledForAll: false,
    });
    assert.equal(await isFeatureEnabled("whatsapp", otherStoreId), false);
    // The per-store list survives the global switch.
    assert.equal(await isFeatureEnabled("whatsapp", storeId), true);
  });

  it("disables it for a store", async () => {
    const off = await call(
      "DELETE",
      `/api/feature-flags/whatsapp/stores/${storeId}`,
      cookies.admin,
    );
    assert.equal(off.status, 200);
    assert.equal(await isFeatureEnabled("whatsapp", storeId), false);
    const rows = await db
      .select()
      .from(storeFeatureFlags)
      .where(eq(storeFeatureFlags.storeId, storeId));
    assert.equal(rows.length, 0);
    const missing = await call(
      "PUT",
      `/api/feature-flags/whatsapp/stores/${randomUUID()}`,
      cookies.admin,
    );
    assert.equal(missing.status, 404);
  });
});
