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
const { categories, productImages, products, stores } = await import(
  "../src/db/schema/catalog.ts"
);
const { files } = await import("../src/db/schema/files.ts");

const origin = "http://localhost:3001";
const password = "test-password-1";

const ready = await pool
  .query('select 1 from "file" limit 1')
  .then(() => true)
  .catch(() => false);

type FilesBody = {
  data: {
    items: {
      id: string;
      url: string;
      name: string;
      kind: string;
      bytes: number | null;
      usedBy: { type: string; id?: string; name?: string }[];
    }[];
    total: number;
    storageBytes: number;
    limitBytes: number | null;
  };
};

describe("store files", {
  concurrency: 1,
  skip: ready ? false : "the file table is not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const categoryId = randomUUID();
  const storeId = randomUUID();
  const productId = randomUUID();
  const base = "https://images.chatel.test";
  const ids = {
    photo: randomUUID(),
    logo: randomUUID(),
    unused: randomUUID(),
    deleted: randomUUID(),
  };
  const cookies = { owner: "", other: "", admin: "" };
  const userIds: string[] = [];

  async function account(name: string, role: string) {
    const email = `files-${name}-${stamp}@chatel.test`;
    const created = await auth.api.createUser({
      body: { email, password, name, role },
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

  function list(cookie: string, query = "", id = storeId) {
    return app.request(`/api/stores/${id}/files${query}`, {
      headers: { origin, cookie },
    });
  }

  before(async () => {
    const owner = await account("owner", ROLES.BUSINESS_OWNER);
    cookies.owner = owner.cookie;
    cookies.other = (await account("other", ROLES.BUSINESS_OWNER)).cookie;
    cookies.admin = (await account("admin", ROLES.ADMIN)).cookie;

    await db
      .insert(categories)
      .values({ id: categoryId, name: `Files ${stamp}` });
    await db.insert(stores).values({
      id: storeId,
      name: `Files ${stamp}`,
      slug: `files-${stamp}`,
      email: `files-${stamp}@chatel.test`,
      categoryId,
      ownerUserId: owner.id,
    });
    const file = (
      id: string,
      name: string,
      kind: "product" | "logo",
      bytes: number,
    ) => ({
      id,
      key: `${kind}/${stamp}-${name}.jpg`,
      url: `${base}/${kind}/${stamp}-${name}.jpg`,
      kind,
      contentType: "image/jpeg",
      bytes,
      storeId,
      uploadedByUserId: owner.id,
      createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
    });
    await db
      .insert(files)
      .values([
        file(ids.photo, "photo", "product", 300),
        file(ids.logo, "logo", "logo", 200),
        file(ids.unused, "unused", "product", 100),
        file(ids.deleted, "deleted", "product", 50),
      ]);
    await db
      .insert(products)
      .values([{ id: productId, storeId, name: "Café", status: "DRAFT" }]);
    await db
      .update(files)
      .set({ name: "Café molido.jpg" })
      .where(eq(files.id, ids.photo));
    const deletedProductId = randomUUID();
    await db.insert(products).values({
      id: deletedProductId,
      storeId,
      name: "Borrado",
      status: "DRAFT",
      deletedAt: new Date(),
    });
    await db.insert(productImages).values([
      {
        id: randomUUID(),
        productId,
        url: `${base}/product/${stamp}-photo.jpg`,
        fileId: ids.photo,
        position: 0,
      },
      {
        id: randomUUID(),
        productId: deletedProductId,
        url: `${base}/product/${stamp}-deleted.jpg`,
        fileId: ids.deleted,
        position: 0,
      },
    ]);
    await db
      .update(stores)
      .set({ logoUrl: `${base}/logo/${stamp}-logo.jpg`, logoFileId: ids.logo })
      .where(eq(stores.id, storeId));
  });

  after(async () => {
    await db
      .update(stores)
      .set({ logoFileId: null })
      .where(eq(stores.id, storeId));
    await db.delete(products).where(eq(products.storeId, storeId));
    await db.delete(files).where(eq(files.storeId, storeId));
    await db.delete(stores).where(eq(stores.id, storeId));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.delete(user).where(inArray(user.id, userIds));
  });

  it("lists a store's images with where each is shown", async () => {
    const response = await list(cookies.owner);
    assert.equal(response.status, 200);
    const { data } = (await response.json()) as FilesBody;
    assert.equal(data.total, 4);
    const byId = new Map(data.items.map((item) => [item.id, item]));
    assert.deepEqual(byId.get(ids.photo)?.usedBy, [
      { type: "product", id: productId, name: "Café" },
    ]);
    assert.deepEqual(byId.get(ids.logo)?.usedBy, [{ type: "logo" }]);
    assert.equal(byId.get(ids.photo)?.name, "Café molido.jpg");
    assert.equal(
      byId.get(ids.logo)?.name,
      `${stamp}-logo.jpg`,
      "without a name, the stored one",
    );
    assert.deepEqual(byId.get(ids.unused)?.usedBy, []);
    assert.deepEqual(
      byId.get(ids.deleted)?.usedBy,
      [],
      "a deleted product does not use its images",
    );
    // Only images in use count once they are a day old.
    assert.equal(data.storageBytes, 500);
  });

  it("filters by kind and by use", async () => {
    const logos = (await (
      await list(cookies.owner, "?kind=logo")
    ).json()) as FilesBody;
    assert.deepEqual(
      logos.data.items.map((item) => item.id),
      [ids.logo],
    );

    const unused = (await (
      await list(cookies.owner, "?used=false")
    ).json()) as FilesBody;
    assert.deepEqual(
      unused.data.items.map((item) => item.id).sort(),
      [ids.unused, ids.deleted].sort(),
    );

    const used = (await (
      await list(cookies.owner, "?used=true&kind=product")
    ).json()) as FilesBody;
    assert.deepEqual(
      used.data.items.map((item) => item.id),
      [ids.photo],
    );

    assert.equal((await list(cookies.owner, "?kind=avatar")).status, 400);
    assert.equal((await list(cookies.owner, "?used=maybe")).status, 400);
  });

  it("is for the owner and admins only", async () => {
    assert.equal((await list(cookies.admin)).status, 200);
    assert.equal((await list(cookies.other)).status, 404);
    assert.equal((await list("")).status, 401);
    assert.equal((await list(cookies.owner, "", randomUUID())).status, 404);
  });
});
