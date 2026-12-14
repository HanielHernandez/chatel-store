import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { inArray } from "drizzle-orm";

process.env.NODE_ENV = "test";

const { app } = await import("../src/app.ts");
const { auth } = await import("../src/auth/auth.ts");
const { ROLES } = await import("../src/auth/roles.ts");
const { db, pool } = await import("../src/db/client.ts");
const { user } = await import("../src/db/schema/auth.ts");
const { siteBanners, siteNotice } = await import("../src/db/schema/site.ts");

const origin = "http://localhost:3001";
const password = "test-password-1";

const ready = await pool
  .query('select id from "site_banner" limit 1')
  .then(() => true)
  .catch(() => false);

type Json = Record<string, unknown>;

describe("site content", {
  skip: ready ? false : "database is not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  const bannerIds: string[] = [];
  const cookies = { admin: "", superAdmin: "", owner: "" };
  let savedNotice: unknown = null;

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
    return signIn.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
  }

  async function call(
    method: string,
    path: string,
    cookie = "",
    body?: unknown,
  ): Promise<{ status: number; data: Json & Json[] }> {
    const response = await app.request(path, {
      method,
      headers: { cookie, origin, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const payload = (await response.json()) as { data: Json & Json[] };
    return { status: response.status, data: payload.data };
  }

  before(async () => {
    const [row] = await db.select().from(siteNotice);
    savedNotice = row ?? null;
    cookies.admin = await signUp("admin", ROLES.ADMIN);
    cookies.superAdmin = await signUp("super", ROLES.SUPER_ADMIN);
    cookies.owner = await signUp("owner", ROLES.BUSINESS_OWNER);
  });

  after(async () => {
    if (bannerIds.length > 0) {
      await db.delete(siteBanners).where(inArray(siteBanners.id, bannerIds));
    }
    await db.delete(siteNotice);
    if (savedNotice) {
      await db
        .insert(siteNotice)
        .values(savedNotice as typeof siteNotice.$inferInsert);
    }
    await db.delete(user).where(inArray(user.id, userIds));
    await pool.end();
  });

  it("lets only admins change the notice, and hides it when off or out of dates", async () => {
    const notice = {
      message: `Aviso ${stamp}`,
      linkUrl: "/terms",
      linkLabel: "Ver más",
      visible: true,
    };
    assert.equal(
      (await call("PUT", "/api/site-content/notice", cookies.owner, notice))
        .status,
      403,
    );
    assert.equal(
      (await call("PUT", "/api/site-content/notice", "", notice)).status,
      401,
    );
    const saved = await call(
      "PUT",
      "/api/site-content/notice",
      cookies.admin,
      notice,
    );
    assert.equal(saved.status, 200);

    let shown = await call("GET", "/api/site-content");
    assert.deepEqual(shown.data.notice, {
      message: notice.message,
      linkUrl: "/terms",
      linkLabel: "Ver más",
    });

    await call("PUT", "/api/site-content/notice", cookies.superAdmin, {
      ...notice,
      visible: false,
    });
    shown = await call("GET", "/api/site-content");
    assert.equal(shown.data.notice, null);

    await call("PUT", "/api/site-content/notice", cookies.admin, {
      ...notice,
      startsAt: new Date(Date.now() + 86_400_000).toISOString(),
    });
    shown = await call("GET", "/api/site-content");
    assert.equal(shown.data.notice, null);
  });

  it("rejects unsafe links and dates out of order", async () => {
    const bad = await call("PUT", "/api/site-content/notice", cookies.admin, {
      message: "x",
      linkUrl: "javascript:alert(1)",
      visible: true,
    });
    assert.equal(bad.status, 400);
    const dates = await call(
      "POST",
      "/api/site-content/banners",
      cookies.admin,
      {
        title: "x",
        startsAt: "2027-01-02T00:00:00Z",
        endsAt: "2027-01-01T00:00:00Z",
      },
    );
    assert.equal(dates.status, 400);
    const empty = await call(
      "POST",
      "/api/site-content/banners",
      cookies.admin,
      {
        text: "solo texto",
      },
    );
    assert.equal(empty.status, 400);
  });

  it("creates, orders, hides and deletes banners", async () => {
    const before = await call("GET", "/api/site-content/admin", cookies.admin);
    const existing = (before.data.banners as Json[]).length;

    for (const title of ["Uno", "Dos", "Tres"]) {
      const created = await call(
        "POST",
        "/api/site-content/banners",
        cookies.admin,
        { title: `${title} ${stamp}`, linkUrl: "#tiendas" },
      );
      assert.equal(created.status, 201);
      bannerIds.push(created.data.id as string);
    }
    assert.equal(
      (
        await call("POST", "/api/site-content/banners", cookies.owner, {
          title: "no",
        })
      ).status,
      403,
    );

    const [one, two, three] = bannerIds as [string, string, string];
    const ordered = await call(
      "PUT",
      "/api/site-content/banners/order",
      cookies.admin,
      { ids: [three, one] },
    );
    assert.equal(ordered.status, 200);
    const ids = (ordered.data as Json[]).map((banner) => banner.id);
    assert.deepEqual(ids.slice(0, 2), [three, one]);
    assert.ok(ids.indexOf(two) > 1);

    const hidden = await call(
      "PUT",
      `/api/site-content/banners/${two}`,
      cookies.admin,
      { title: `Dos ${stamp}`, active: false },
    );
    assert.equal(hidden.status, 200);
    await call("PUT", `/api/site-content/banners/${one}`, cookies.admin, {
      title: `Uno ${stamp}`,
      endsAt: new Date(Date.now() - 1000).toISOString(),
      startsAt: new Date(Date.now() - 86_400_000).toISOString(),
    });

    const shown = await call("GET", "/api/site-content");
    const titles = (shown.data.banners as Json[]).map((b) => b.title);
    assert.ok(titles.includes(`Tres ${stamp}`));
    assert.ok(!titles.includes(`Dos ${stamp}`));
    assert.ok(!titles.includes(`Uno ${stamp}`));

    assert.equal(
      (
        await call(
          "DELETE",
          `/api/site-content/banners/${three}`,
          cookies.admin,
        )
      ).status,
      200,
    );
    const after = await call("GET", "/api/site-content/admin", cookies.admin);
    assert.equal((after.data.banners as Json[]).length, existing + 2);
    assert.equal(
      (await call("GET", "/api/site-content/admin", cookies.owner)).status,
      403,
    );
  });
});
