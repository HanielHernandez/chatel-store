import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { eq, inArray, or } from "drizzle-orm";

process.env.NODE_ENV = "test";

const { app } = await import("../src/app.ts");
const { auth } = await import("../src/auth/auth.ts");
const { ROLES } = await import("../src/auth/roles.ts");
const { db, pool } = await import("../src/db/client.ts");
const { user } = await import("../src/db/schema/auth.ts");
const { categories, stores } = await import("../src/db/schema/catalog.ts");
const { files } = await import("../src/db/schema/files.ts");
const { env } = await import("../src/config/env.ts");

const password = "test-password-1";
const origin = "http://localhost:3001";
const stamp = Date.now();
const emails: string[] = [];
const userIds: string[] = [];
const categoryIds: string[] = [];
const imageBase = (env.R2_PUBLIC_URL ?? "https://images.chatel.test").replace(
  /\/$/,
  "",
);
/** URLs the store image upload could have returned. */
const logoUrl = `${imageBase}/stores/logos/${stamp}.png`;
const coverUrl = `${imageBase}/stores/covers/${stamp}.png`;

async function databaseReady(): Promise<boolean> {
  try {
    await pool.query('select 1 from "user" limit 1');
    await pool.query('select 1 from "category" limit 1');
    await pool.query('select 1 from "store" limit 1');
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

async function send(
  path: string,
  method: string,
  cookie?: string,
  body?: unknown,
): Promise<Response> {
  const headers: Record<string, string> = { origin };

  if (body !== undefined) {
    headers["content-type"] = "application/json";
  }

  if (cookie) {
    headers.cookie = cookie;
  }

  return app.request(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function signIn(email: string): Promise<string> {
  const response = await send("/api/auth/sign-in/email", "POST", undefined, {
    email,
    password,
  });
  assert.equal(response.status, 200);
  const cookie = sessionCookie(response);
  assert.ok(cookie.length > 0);
  return cookie;
}

async function createAccount(
  cookie: string,
  role: string,
): Promise<{ id: string; email: string }> {
  const email = `${role.toLowerCase()}-${emails.length}-${stamp}@chatel.test`;
  emails.push(email);
  const response = await send("/api/auth/admin/create-user", "POST", cookie, {
    email,
    password,
    name: role,
    role,
  });
  assert.equal(response.status, 200);
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);
  assert.ok(row);
  userIds.push(row.id);
  return { id: row.id, email };
}

type CategoryBody = {
  id: string;
  name: string;
  sortOrder: number;
  deletedAt: string | null;
};

type StoreBody = {
  id: string;
  name: string;
  slug: string;
  phone: string | null;
  whatsapp: string | null;
  email: string;
  logoUrl: string | null;
  coverImageUrl: string | null;
  latitude: number | null;
  longitude: number | null;
  openingHours: { days: string[]; open: string; close: string }[] | null;
  status: string;
  ownerUserId: string;
  sortOrder: number;
  category: { id: string; name: string };
  deletedAt: string | null;
};

type ListBody<T> = {
  data: {
    items: T[];
    page: number;
    pageSize: number;
    total: number;
  };
};

function storeInput(categoryId: string, extra: Record<string, unknown> = {}) {
  return {
    name: `Tienda ${stamp}`,
    description: "Ropa y accesorios de Altamira.",
    logoUrl,
    coverImageUrl: coverUrl,
    address: "Altamira, Managua",
    latitude: 12.136389,
    longitude: -86.273056,
    categoryId,
    phone: "+505 8888 1234",
    whatsapp: "+505 8888 9999",
    openingHours: [
      { days: ["friday", "monday"], open: "08:00", close: "17:00" },
      { days: ["saturday"], open: "18:00", close: "02:00" },
    ],
    email: `tienda-${stamp}@example.com`,
    ...extra,
  };
}

async function listAll<T>(path: string, order: "asc" | "desc"): Promise<T[]> {
  const items: T[] = [];
  let page = 1;
  let total = 0;

  do {
    const response = await send(
      `${path}?page=${page}&pageSize=100&sort=order&order=${order}`,
      "GET",
    );
    assert.equal(response.status, 200);
    const body = (await response.json()) as ListBody<T>;
    total = body.data.total;
    items.push(...body.data.items);
    page += 1;
  } while (items.length < total && page < 20);

  return items;
}

describe("stores and categories", {
  concurrency: 1,
  skip: ready ? false : "catalog tables are not migrated",
}, () => {
  let adminCookie = "";
  let ownerCookie = "";
  let otherOwnerCookie = "";
  let customerCookie = "";
  let otherOwnerId = "";
  let customerId = "";

  before(async () => {
    const superEmail = `super-${stamp}@chatel.test`;
    emails.push(superEmail);
    await auth.api.createUser({
      body: {
        email: superEmail,
        password,
        name: "Test Super Admin",
        role: ROLES.SUPER_ADMIN,
      },
    });
    const [superUser] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, superEmail))
      .limit(1);
    assert.ok(superUser);
    userIds.push(superUser.id);

    const superCookie = await signIn(superEmail);
    const admin = await createAccount(superCookie, ROLES.ADMIN);
    adminCookie = await signIn(admin.email);

    const owner = await createAccount(adminCookie, ROLES.BUSINESS_OWNER);
    ownerCookie = await signIn(owner.email);
    await db.insert(files).values(
      [
        { url: logoUrl, kind: "logo" as const },
        { url: coverUrl, kind: "cover" as const },
      ].map(({ url, kind }) => ({
        id: randomUUID(),
        key: url.slice(imageBase.length + 1),
        url,
        kind,
        contentType: "image/png",
        bytes: 1000,
        storeId: null,
        uploadedByUserId: owner.id,
      })),
    );

    const otherOwner = await createAccount(adminCookie, ROLES.BUSINESS_OWNER);
    otherOwnerId = otherOwner.id;
    otherOwnerCookie = await signIn(otherOwner.email);

    const customer = await createAccount(adminCookie, ROLES.CUSTOMER);
    customerId = customer.id;
    customerCookie = await signIn(customer.email);
    emails.push(`tienda-${stamp}@example.com`, `segunda-${stamp}@example.com`);
  });

  after(async () => {
    await db.delete(files).where(inArray(files.url, [logoUrl, coverUrl]));
    const storeFilters = [];
    if (userIds.length > 0) {
      storeFilters.push(inArray(stores.ownerUserId, userIds));
    }
    if (emails.length > 0) {
      storeFilters.push(inArray(stores.email, emails));
    }
    if (storeFilters.length > 0) {
      await db.delete(stores).where(or(...storeFilters));
    }

    if (categoryIds.length > 0) {
      await db.delete(categories).where(inArray(categories.id, categoryIds));
    }

    if (emails.length > 0) {
      await db.delete(user).where(inArray(user.email, emails));
    }
  });

  it("keeps writes behind an admin, super admin, or the store owner", async () => {
    const anonymous = await send(
      "/api/stores",
      "POST",
      undefined,
      storeInput(randomUUID()),
    );
    assert.equal(anonymous.status, 401);

    const customerCategory = await send(
      "/api/categories",
      "POST",
      customerCookie,
      { name: `Cliente ${stamp}` },
    );
    assert.equal(customerCategory.status, 403);

    const created = await send("/api/categories", "POST", adminCookie, {
      name: `Moda ${stamp}`,
      sortOrder: 10,
    });
    assert.equal(created.status, 201);
    const category = ((await created.json()) as { data: CategoryBody }).data;
    categoryIds.push(category.id);
    assert.equal(category.sortOrder, 10);
    assert.equal(category.deletedAt, null);

    const duplicate = await send("/api/categories", "POST", adminCookie, {
      name: `moda ${stamp}`,
    });
    assert.equal(duplicate.status, 409);

    const later = await send("/api/categories", "POST", adminCookie, {
      name: `Hogar ${stamp}`,
      sortOrder: 30,
    });
    assert.equal(later.status, 201);
    const second = ((await later.json()) as { data: CategoryBody }).data;
    categoryIds.push(second.id);

    const sorted = await listAll<CategoryBody>("/api/categories", "asc");
    const firstIndex = sorted.findIndex((item) => item.id === category.id);
    const secondIndex = sorted.findIndex((item) => item.id === second.id);
    assert.ok(firstIndex >= 0 && secondIndex > firstIndex);

    const customerStore = await send(
      "/api/stores",
      "POST",
      customerCookie,
      storeInput(category.id),
    );
    assert.equal(customerStore.status, 403);

    const createdStore = await send(
      "/api/stores",
      "POST",
      ownerCookie,
      storeInput(category.id, { sortOrder: 4 }),
    );
    assert.equal(createdStore.status, 201);
    const store = ((await createdStore.json()) as { data: StoreBody }).data;
    assert.equal(Object.hasOwn(store, "password"), false);
    assert.equal(store.status, "DRAFT");
    assert.equal(store.slug, `tienda-${stamp}`);
    assert.equal(store.logoUrl, logoUrl);
    assert.equal(store.coverImageUrl, coverUrl);
    const [linked] = await db
      .select({
        logoFileId: stores.logoFileId,
        coverFileId: stores.coverFileId,
      })
      .from(stores)
      .where(eq(stores.id, store.id));
    assert.ok(linked?.logoFileId, "the logo points to its file");
    assert.ok(linked?.coverFileId, "the cover points to its file");
    const [claimed] = await db
      .select({ storeId: files.storeId })
      .from(files)
      .where(eq(files.url, logoUrl));
    assert.equal(
      claimed?.storeId,
      store.id,
      "the logo now belongs to the store",
    );
    assert.equal(store.whatsapp, "+505 8888 9999");
    assert.deepEqual(store.openingHours, [
      { days: ["monday", "friday"], open: "08:00", close: "17:00" },
      { days: ["saturday"], open: "18:00", close: "02:00" },
    ]);
    assert.equal(store.category.id, category.id);
    assert.equal(store.sortOrder, 4);
    assert.ok(store.latitude !== null);
    assert.ok(store.longitude !== null);
    assert.ok(Math.abs(store.latitude - 12.136389) < 0.000001);
    assert.ok(Math.abs(store.longitude + 86.273056) < 0.000001);

    const [account] = await db
      .select({ id: user.id, role: user.role })
      .from(user)
      .where(eq(user.email, `tienda-${stamp}@example.com`))
      .limit(1);
    assert.ok(account);
    assert.equal(account.role, ROLES.BUSINESS_OWNER);
    assert.equal(store.ownerUserId, account.id);

    // A draft is public only after an admin approves it.
    const approved = await send(
      `/api/stores/${store.id}/status`,
      "PATCH",
      adminCookie,
      { status: "ACTIVE" },
    );
    assert.equal(approved.status, 200);

    const listed = await send(
      `/api/stores?categoryId=${category.id}&sort=order&order=asc`,
      "GET",
    );
    assert.equal(listed.status, 200);
    const list = (await listed.json()) as ListBody<StoreBody>;
    assert.equal(list.data.page, 1);
    assert.equal(list.data.pageSize, 20);
    assert.equal(list.data.total, 1);
    assert.equal(list.data.items[0]?.id, store.id);

    const bySlug = await send(`/api/stores/slug/${store.slug}`, "GET");
    assert.equal(bySlug.status, 200);
    const bySlugBody = (await bySlug.json()) as { data: StoreBody };
    assert.equal(bySlugBody.data.id, store.id);

    const missingSlug = await send("/api/stores/slug/no-existe", "GET");
    assert.equal(missingSlug.status, 404);

    const blocked = await send(
      `/api/stores/${store.id}`,
      "PATCH",
      otherOwnerCookie,
      {
        phone: "+505 7777 0000",
      },
    );
    assert.equal(blocked.status, 403);

    const reassignedByOwner = await send(
      `/api/stores/${store.id}`,
      "PATCH",
      ownerCookie,
      { ownerUserId: otherOwnerId },
    );
    assert.equal(reassignedByOwner.status, 403);

    const edited = await send(`/api/stores/${store.id}`, "PATCH", adminCookie, {
      phone: "+505 7777 0000",
    });
    assert.equal(edited.status, 200);
    assert.equal(
      ((await edited.json()) as { data: StoreBody }).data.phone,
      "+505 7777 0000",
    );

    const reassigned = await send(
      `/api/stores/${store.id}`,
      "PATCH",
      adminCookie,
      { ownerUserId: customerId },
    );
    assert.equal(reassigned.status, 200);
    assert.equal(
      ((await reassigned.json()) as { data: StoreBody }).data.ownerUserId,
      customerId,
    );

    const ownerBlocked = await send(
      `/api/stores/${store.id}`,
      "PATCH",
      ownerCookie,
      { name: "No permitido" },
    );
    assert.equal(ownerBlocked.status, 403);

    const secondStore = await send(
      "/api/stores",
      "POST",
      adminCookie,
      storeInput(category.id, {
        name: `Segunda ${stamp}`,
        email: `segunda-${stamp}@example.com`,
        // The first store's images are not this one's to use.
        logoUrl: undefined,
        coverImageUrl: undefined,
        sortOrder: 9,
      }),
    );
    assert.equal(secondStore.status, 201);
    const extra = ((await secondStore.json()) as { data: StoreBody }).data;

    if (env.R2_PUBLIC_URL) {
      // Another store's logo, or an address on the web, is refused.
      for (const url of [logoUrl, "https://example.com/logo.png"]) {
        const borrowed = await send(
          `/api/stores/${extra.id}`,
          "PATCH",
          adminCookie,
          { logoUrl: url },
        );
        assert.equal(borrowed.status, 400);
      }
    }

    const page = await send(
      `/api/stores?categoryId=${category.id}&page=1&pageSize=1&sort=order&order=asc`,
      "GET",
      adminCookie,
    );
    const pageBody = (await page.json()) as ListBody<StoreBody>;
    assert.equal(pageBody.data.total, 2);
    assert.equal(pageBody.data.items.length, 1);
    assert.equal(pageBody.data.items[0]?.id, store.id);

    const nextPage = await send(
      `/api/stores?categoryId=${category.id}&page=2&pageSize=1&sort=order&order=asc`,
      "GET",
      adminCookie,
    );
    const nextBody = (await nextPage.json()) as ListBody<StoreBody>;
    assert.equal(nextBody.data.items[0]?.id, extra.id);

    const categoryBlocked = await send(
      `/api/categories/${category.id}`,
      "DELETE",
      adminCookie,
    );
    assert.equal(categoryBlocked.status, 409);

    const removed = await send(
      `/api/stores/${store.id}`,
      "DELETE",
      customerCookie,
    );
    assert.equal(removed.status, 200);
    const removedBody = (await removed.json()) as {
      data: { id: string; deletedAt: string };
    };
    assert.equal(removedBody.data.id, store.id);
    assert.ok(removedBody.data.deletedAt);

    const missing = await send(`/api/stores/${store.id}`, "GET");
    assert.equal(missing.status, 404);

    const afterDelete = (await send(
      `/api/stores?categoryId=${category.id}`,
      "GET",
      adminCookie,
    ).then((response) => response.json())) as ListBody<StoreBody>;
    assert.equal(afterDelete.data.total, 1);
    assert.equal(afterDelete.data.items[0]?.id, extra.id);

    const removedExtra = await send(
      `/api/stores/${extra.id}`,
      "DELETE",
      adminCookie,
    );
    assert.equal(removedExtra.status, 200);

    const removedCategory = await send(
      `/api/categories/${category.id}`,
      "DELETE",
      adminCookie,
    );
    assert.equal(removedCategory.status, 200);
    const gone = await send(`/api/categories/${category.id}`, "GET");
    assert.equal(gone.status, 404);
  });

  it("rejects an invalid store before saving it", async () => {
    const created = await send("/api/categories", "POST", adminCookie, {
      name: `Alimentos ${stamp}`,
    });
    assert.equal(created.status, 201);
    const category = ((await created.json()) as { data: CategoryBody }).data;
    categoryIds.push(category.id);

    const invalid = await send(
      "/api/stores",
      "POST",
      ownerCookie,
      storeInput(category.id, { latitude: 120 }),
    );
    assert.equal(invalid.status, 400);

    const empty = await send(
      `/api/categories/${category.id}`,
      "PATCH",
      adminCookie,
      {},
    );
    assert.equal(empty.status, 400);

    const tooBig = await send("/api/stores?pageSize=101", "GET");
    assert.equal(tooBig.status, 400);
  });
});
