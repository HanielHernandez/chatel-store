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
const { env } = await import("../src/config/env.ts");
const { categories, productImages, products, stores } = await import(
  "../src/db/schema/catalog.ts"
);
const { files } = await import("../src/db/schema/files.ts");

const origin = "http://localhost:3001";
const password = "test-password-1";

async function databaseReady(): Promise<boolean> {
  try {
    await pool.query('select stock from "product" limit 1');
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

type ProductPage = {
  data: {
    items: { name: string; status: string; price: number | null }[];
    total: number;
    page: number;
    pageSize: number;
  };
};

describe("store product endpoints", {
  skip: ready ? false : "product tables are not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const categoryId = randomUUID();
  const storeId = randomUUID();
  const userIds: string[] = [];
  const owner = { id: "", cookie: "" };
  const other = { id: "", cookie: "" };

  async function account(label: string) {
    const email = `${label}-${stamp}@chatel.test`;
    const created = await auth.api.createUser({
      body: { email, password, name: label, role: ROLES.BUSINESS_OWNER },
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

  function get(query: string, cookie: string, id = storeId) {
    return app.request(`/api/stores/${id}/products${query}`, {
      headers: { origin, cookie },
    });
  }

  before(async () => {
    Object.assign(owner, await account("lister"));
    Object.assign(other, await account("outsider"));
    await db
      .insert(categories)
      .values({ id: categoryId, name: `Products ${stamp}` });
    await db.insert(stores).values({
      id: storeId,
      name: `Products ${stamp}`,
      slug: `products-${stamp}`,
      email: `products-${stamp}@chatel.test`,
      categoryId,
      ownerUserId: owner.id,
    });
    await db.insert(products).values([
      { id: randomUUID(), storeId, name: "Borrador", status: "DRAFT" },
      {
        id: randomUUID(),
        storeId,
        name: "Café activo",
        price: 180,
        currency: "NIO",
        sku: "CAF-1",
        status: "ACTIVE",
      },
      { id: randomUUID(), storeId, name: "Archivado", status: "ARCHIVED" },
      {
        id: randomUUID(),
        storeId,
        name: "Borrado",
        status: "DRAFT",
        deletedAt: new Date(),
      },
    ]);
    // The photos the tests save, as the product image upload records them.
    const names = ["a", "b", "t1", "t2", "t3"];
    for (let index = 0; index < 9; index += 1) {
      names.push(`m${index}`);
    }
    await db.insert(files).values(
      names.map((name) => {
        const url = imageUrl(name);
        return {
          id: randomUUID(),
          key: `products/${stamp}-${name}.jpg`,
          url,
          kind: "product" as const,
          contentType: "image/jpeg",
          bytes: 1000,
          storeId,
          uploadedByUserId: owner.id,
        };
      }),
    );
  });

  after(async () => {
    await db.delete(products).where(eq(products.storeId, storeId));
    await db.delete(stores).where(eq(stores.id, storeId));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.delete(user).where(inArray(user.id, userIds));
  });

  it("lists every status for the owner, without deleted products", async () => {
    const response = await get("", owner.cookie);
    assert.equal(response.status, 200);
    const body = (await response.json()) as ProductPage;
    assert.equal(body.data.total, 3);
    assert.deepEqual(body.data.items.map((item) => item.status).sort(), [
      "ACTIVE",
      "ARCHIVED",
      "DRAFT",
    ]);
  });

  it("filters by status and searches the name or SKU", async () => {
    const drafts = (await (
      await get("?status=DRAFT", owner.cookie)
    ).json()) as ProductPage;
    assert.deepEqual(
      drafts.data.items.map((item) => item.name),
      ["Borrador"],
    );

    const bySku = (await (
      await get("?q=caf-1", owner.cookie)
    ).json()) as ProductPage;
    assert.deepEqual(
      bySku.data.items.map((item) => item.name),
      ["Café activo"],
    );

    const wildcard = (await (
      await get("?q=%25", owner.cookie)
    ).json()) as ProductPage;
    assert.equal(wildcard.data.total, 0, "% is searched literally");
  });

  it("paginates", async () => {
    const body = (await (
      await get("?pageSize=2&page=2", owner.cookie)
    ).json()) as ProductPage;
    assert.equal(body.data.total, 3);
    assert.equal(body.data.items.length, 1);
  });

  it("refuses other users, guests, unknown stores and bad queries", async () => {
    assert.equal((await get("", other.cookie)).status, 403);
    assert.equal((await get("", "")).status, 401);
    assert.equal((await get("", owner.cookie, randomUUID())).status, 404);
    assert.equal((await get("?status=PUBLISHED", owner.cookie)).status, 400);
  });

  function send(method: string, path: string, cookie: string, body?: unknown) {
    return app.request(path, {
      method,
      headers: { origin, cookie, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  /** A URL the product image upload could have returned. */
  function imageUrl(name: string): string {
    const base = (env.R2_PUBLIC_URL ?? "https://images.chatel.test").replace(
      /\/$/,
      "",
    );
    return `${base}/products/${stamp}-${name}.jpg`;
  }

  type ProductBody = {
    data: {
      id: string;
      name: string;
      price: number | null;
      currency: string | null;
      sku: string | null;
      status: string;
      imageUrl: string | null;
      images: string[];
    };
    error?: {
      code: string;
      details?: { fieldErrors?: Record<string, string[]> };
    };
  };

  async function createProduct(body: unknown, cookie = owner.cookie) {
    const response = await send(
      "POST",
      `/api/stores/${storeId}/products`,
      cookie,
      body,
    );
    return {
      status: response.status,
      body: (await response.json()) as ProductBody,
    };
  }

  it("creates a draft without a price, and an active product with images", async () => {
    const draft = await createProduct({ name: "Sin precio todavía" });
    assert.equal(draft.status, 201);
    assert.equal(draft.body.data.status, "DRAFT");
    assert.equal(draft.body.data.price, null);
    assert.deepEqual(draft.body.data.images, []);

    const images = [imageUrl("a"), imageUrl("b")];
    const active = await createProduct({
      name: "Café 400 g",
      description: "Molido",
      price: 185.5,
      currency: "NIO",
      sku: "CAF-400",
      stock: 4,
      status: "ACTIVE",
      images,
    });
    assert.equal(active.status, 201);
    assert.equal(active.body.data.status, "ACTIVE");
    assert.deepEqual(active.body.data.images, images);
    assert.equal(active.body.data.imageUrl, images[0], "first image is main");
    const linked = await db
      .select({ fileId: productImages.fileId })
      .from(productImages)
      .where(eq(productImages.productId, active.body.data.id));
    assert.equal(linked.length, 2);
    assert.ok(
      linked.every((row) => row.fileId),
      "each image points to its file",
    );

    const fetched = await send(
      "GET",
      `/api/products/${active.body.data.id}`,
      owner.cookie,
    );
    assert.equal(fetched.status, 200);
    assert.deepEqual(
      ((await fetched.json()) as ProductBody).data.images,
      images,
    );
  });

  it("enforces price, currency, image and SKU rules", async () => {
    const activeNoPrice = await createProduct({ name: "X", status: "ACTIVE" });
    assert.equal(activeNoPrice.status, 400);
    assert.ok(activeNoPrice.body.error?.details?.fieldErrors?.price);

    // A store sells in one currency: a price takes it, another is refused.
    const priceNoCurrency = await createProduct({
      name: "Sin moneda",
      price: 10,
    });
    assert.equal(priceNoCurrency.status, 201);
    assert.equal(priceNoCurrency.body.data.currency, "NIO");

    const otherCurrency = await createProduct({
      name: "X",
      price: 10,
      currency: "USD",
    });
    assert.equal(otherCurrency.status, 400);
    assert.deepEqual(otherCurrency.body.error?.details?.fieldErrors?.currency, [
      "Esta tienda vende en córdobas (C$).",
    ]);

    if (env.R2_PUBLIC_URL) {
      const foreign = await createProduct({
        name: "X",
        images: ["https://example.com/tracker.jpg"],
      });
      assert.equal(foreign.status, 400);
      assert.ok(foreign.body.error?.details?.fieldErrors?.images);
    }

    const tooMany = await createProduct({
      name: "X",
      images: Array.from({ length: 9 }, (_, index) => imageUrl(`m${index}`)),
    });
    assert.equal(tooMany.status, 400);

    const repeated = await createProduct({ name: "X", sku: "caf-1" });
    assert.equal(repeated.status, 409);
    assert.equal(repeated.body.error?.code, "SKU_TAKEN");

    const privileged = await createProduct({
      name: "X",
      storeId: randomUUID(),
    });
    assert.equal(privileged.status, 400, "unknown fields are refused");
  });

  it("edits fields, reorders images, and changes the status", async () => {
    const created = await createProduct({
      name: "Té",
      images: [imageUrl("t1"), imageUrl("t2"), imageUrl("t3")],
    });
    const path = `/api/products/${created.body.data.id}`;

    const reordered = [imageUrl("t3"), imageUrl("t1")];
    const edit = await send("PATCH", path, owner.cookie, {
      name: "Té verde",
      price: 90,
      currency: "NIO",
      images: reordered,
    });
    assert.equal(edit.status, 200);
    const edited = (await edit.json()) as ProductBody;
    assert.equal(edited.data.name, "Té verde");
    assert.deepEqual(edited.data.images, reordered);
    assert.equal(edited.data.imageUrl, imageUrl("t3"));
    const rows = await db
      .select()
      .from(productImages)
      .where(eq(productImages.productId, created.body.data.id));
    assert.equal(rows.length, 2, "removed images are gone");

    const activate = await send("PATCH", path, owner.cookie, {
      status: "ACTIVE",
    });
    assert.equal(activate.status, 200);
    assert.equal(
      ((await activate.json()) as ProductBody).data.status,
      "ACTIVE",
    );

    // Clearing the price of an active product breaks its rule.
    const noPrice = await send("PATCH", path, owner.cookie, { price: null });
    assert.equal(noPrice.status, 400);

    const ownSku = await send("PATCH", path, owner.cookie, { sku: "TE-1" });
    assert.equal(ownSku.status, 200);
    const sameSku = await send("PATCH", path, owner.cookie, { sku: "te-1" });
    assert.equal(sameSku.status, 200, "its own SKU is not a conflict");

    assert.equal((await send("PATCH", path, owner.cookie, {})).status, 400);
  });

  it("deletes a product, which then leaves the list and frees its SKU", async () => {
    const created = await createProduct({ name: "Para borrar", sku: "DEL-1" });
    const path = `/api/products/${created.body.data.id}`;
    assert.equal((await send("DELETE", path, owner.cookie)).status, 200);
    assert.equal((await send("GET", path, owner.cookie)).status, 404);
    assert.equal((await send("DELETE", path, owner.cookie)).status, 404);
    assert.equal(
      (await createProduct({ name: "Nuevo", sku: "DEL-1" })).status,
      201,
    );
  });

  it("hides one store's products from other users", async () => {
    const created = await createProduct({ name: "Privado" });
    const path = `/api/products/${created.body.data.id}`;
    assert.equal((await send("GET", path, other.cookie)).status, 404);
    assert.equal(
      (await send("PATCH", path, other.cookie, { name: "Mío" })).status,
      404,
    );
    assert.equal((await send("DELETE", path, other.cookie)).status, 404);
    assert.equal(
      (await createProduct({ name: "X" }, other.cookie)).status,
      403,
    );
    assert.equal((await send("GET", path, "")).status, 401);
  });
});
