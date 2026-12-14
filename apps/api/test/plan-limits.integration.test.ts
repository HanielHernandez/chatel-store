import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { and, eq, inArray, isNull } from "drizzle-orm";

process.env.NODE_ENV = "test";

const { app } = await import("../src/app.ts");
const { auth } = await import("../src/auth/auth.ts");
const { ROLES } = await import("../src/auth/roles.ts");
const { db, pool } = await import("../src/db/client.ts");
const { env } = await import("../src/config/env.ts");
const { user } = await import("../src/db/schema/auth.ts");
const { categories, productImages, products, stores } = await import(
  "../src/db/schema/catalog.ts"
);
const { importItems, importJobs } = await import("../src/db/schema/imports.ts");
const { ownerSubscriptions, plans } = await import("../src/db/schema/plans.ts");
const { files } = await import("../src/db/schema/files.ts");

const origin = "http://localhost:3001";
const password = "test-password-1";

async function databaseReady(): Promise<boolean> {
  try {
    await pool.query('select 1 from "plan" limit 1');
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

type ErrorBody = {
  error: { code: string; message: string; details?: { resource?: string } };
};

describe("plan limits", {
  concurrency: 1,
  skip: ready ? false : "plan tables are not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const planId = `tiny-${stamp}`;
  const categoryId = randomUUID();
  const storeId = randomUUID();
  const owner = { id: "", cookie: "" };
  const megabyte = 1024 * 1024;

  function send(method: string, path: string, body?: unknown) {
    return app.request(path, {
      method,
      headers: {
        origin,
        cookie: owner.cookie,
        "content-type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  function imageUrl(name: string): string {
    const base = (env.R2_PUBLIC_URL ?? "https://images.chatel.test").replace(
      /\/$/,
      "",
    );
    return `${base}/products/${stamp}-${name}.jpg`;
  }

  function imageBase(): string {
    return (env.R2_PUBLIC_URL ?? "https://images.chatel.test").replace(
      /\/$/,
      "",
    );
  }

  /** Records uploaded files of the store, as the image upload would. */
  async function recordFiles(
    values: {
      url: string;
      kind?: "product" | "logo";
      bytes?: number;
      createdAt?: Date;
    }[],
  ): Promise<string[]> {
    const rows = values.map((value) => ({
      id: randomUUID(),
      key: value.url.slice(imageBase().length + 1),
      url: value.url,
      kind: value.kind ?? ("product" as const),
      contentType: "image/jpeg",
      bytes: value.bytes ?? 0,
      storeId,
      uploadedByUserId: owner.id,
      ...(value.createdAt ? { createdAt: value.createdAt } : {}),
    }));
    await db.insert(files).values(rows);
    return rows.map((row) => row.id);
  }

  async function expectLimit(response: Response, resource: string) {
    assert.equal(response.status, 409);
    const body = (await response.json()) as ErrorBody;
    assert.equal(body.error.code, "PLAN_LIMIT_REACHED");
    assert.equal(body.error.details?.resource, resource);
    assert.match(body.error.message, /plan Mini/);
  }

  before(async () => {
    await db.insert(plans).values({
      id: planId,
      name: "Mini",
      price: 100,
      maxProducts: 2,
      maxImagesPerProduct: 2,
      maxVariantsPerProduct: 2,
      maxStorageMb: 1,
      maxImportsPerMonth: 1,
    });
    const email = `plans-${stamp}@chatel.test`;
    const created = await auth.api.createUser({
      body: { email, password, name: "Plan", role: ROLES.BUSINESS_OWNER },
    });
    owner.id = created.user.id;
    await db
      .insert(ownerSubscriptions)
      .values({ userId: owner.id, planId, price: 80 });
    const signIn = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
    });
    owner.cookie = sessionCookie(signIn);
    await db
      .insert(categories)
      .values({ id: categoryId, name: `Plans ${stamp}` });
    await db.insert(stores).values({
      id: storeId,
      name: `Plans ${stamp}`,
      slug: `plans-${stamp}`,
      email,
      categoryId,
      ownerUserId: owner.id,
    });
  });

  after(async () => {
    await db.delete(importJobs).where(eq(importJobs.storeId, storeId));
    await db
      .update(stores)
      .set({ logoFileId: null })
      .where(eq(stores.id, storeId));
    await db.delete(files).where(eq(files.storeId, storeId));
    await db.delete(products).where(eq(products.storeId, storeId));
    await db.delete(stores).where(eq(stores.id, storeId));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.delete(user).where(inArray(user.id, [owner.id]));
    await db.delete(plans).where(eq(plans.id, planId));
  });

  it("limits photos and variants, but keeps what a product already has", async () => {
    await recordFiles(
      ["a", "b", "c", "d"].map((name) => ({ url: imageUrl(name) })),
    );
    const tooManyPhotos = await send(
      "POST",
      `/api/stores/${storeId}/products`,
      {
        name: "Con tres fotos",
        images: [imageUrl("a"), imageUrl("b"), imageUrl("c")],
      },
    );
    await expectLimit(tooManyPhotos, "images");

    const tooManyVariants = await send(
      "POST",
      `/api/stores/${storeId}/products`,
      {
        name: "Con tres variantes",
        variants: [{ name: "S" }, { name: "M" }, { name: "L" }],
      },
    );
    await expectLimit(tooManyVariants, "variants");

    // A product saved before the plan, with more photos than it allows.
    const legacyId = randomUUID();
    await db.insert(products).values({
      id: legacyId,
      storeId,
      name: "De antes",
      status: "DRAFT",
    });
    await db.insert(productImages).values(
      ["a", "b", "c"].map((name, position) => ({
        id: randomUUID(),
        productId: legacyId,
        url: imageUrl(name),
        position,
      })),
    );
    const renamed = await send("PATCH", `/api/products/${legacyId}`, {
      name: "De antes, renombrado",
      images: [imageUrl("b"), imageUrl("a"), imageUrl("c")],
    });
    assert.equal(renamed.status, 200, "reordering keeps three photos");
    const more = await send("PATCH", `/api/products/${legacyId}`, {
      images: ["a", "b", "c", "d"].map(imageUrl),
    });
    await expectLimit(more, "images");
  });

  it("refuses a new product past the plan, and reports usage", async () => {
    const second = await send("POST", `/api/stores/${storeId}/products`, {
      name: "Segundo",
    });
    assert.equal(second.status, 201);

    const third = await send("POST", `/api/stores/${storeId}/products`, {
      name: "Tercero",
    });
    await expectLimit(third, "products");

    const usage = await send("GET", `/api/stores/${storeId}/plan-usage`);
    assert.equal(usage.status, 200);
    const body = (await usage.json()) as {
      data: {
        plan: { id: string; limits: { maxStorageBytes: number } };
        price: number;
        usage: {
          products: number;
          mostImagesOnAProduct: number;
          mostVariantsOnAProduct: number;
        };
      };
    };
    assert.equal(body.data.plan.id, planId);
    assert.equal(body.data.plan.limits.maxStorageBytes, megabyte);
    assert.equal(body.data.price, 80);
    assert.equal(body.data.usage.products, 2);
    assert.equal(body.data.usage.mostImagesOnAProduct, 3);
    assert.equal(body.data.usage.mostVariantsOnAProduct, 0);
  });

  it("refuses confirming an import that would pass the product limit", async () => {
    // Free a slot: one more product fits, but the import brings two.
    const [first] = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.storeId, storeId))
      .limit(1);
    assert.ok(first);
    const removed = await send("DELETE", `/api/products/${first.id}`);
    assert.equal(removed.status, 200);

    const jobId = randomUUID();
    await db.insert(importJobs).values({
      id: jobId,
      userId: owner.id,
      storeId,
      kind: "sheet",
      storageKey: `imports/${owner.id}/${jobId}/seed.csv`,
      originalFilename: "seed.csv",
      status: "review",
    });
    await db.insert(importItems).values(
      ["Uno", "Dos"].map((name, position) => ({
        id: randomUUID(),
        jobId,
        position,
        data: { name, price: 10, currency: "NIO" },
        valid: true,
        errors: [],
        action: "create" as const,
      })),
    );
    const confirmed = await send("POST", `/api/imports/${jobId}/confirm`, {});
    await expectLimit(confirmed, "products");
    const after = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.storeId, storeId));
    assert.equal(after.length, 2, "nothing was created");
  });

  it("allows the plan's imports per month", async () => {
    // The import above was started this month and is the only one allowed.
    const started = await send("POST", "/api/imports/image-uploads", {
      storeId,
      filename: "menu.png",
      contentType: "image/png",
      size: 1000,
    });
    await expectLimit(started, "imports");

    // Last month's imports don't count.
    await db
      .update(importJobs)
      .set({ createdAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000) })
      .where(eq(importJobs.storeId, storeId));
    const nextMonth = await send("POST", "/api/imports/image-uploads", {
      storeId,
      filename: "menu.png",
      contentType: "image/png",
      size: 1000,
    });
    assert.notEqual(nextMonth.status, 409);
  });

  it("counts image storage of live products, the logo and recent uploads", async () => {
    const [product] = await db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.storeId, storeId), isNull(products.deletedAt)))
      .limit(1);
    assert.ok(product);
    const old = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    const logoUrl = `${imageBase()}/stores/logos/${stamp}.png`;
    const [usedId, , logoId] = await recordFiles([
      // On a live product: counts.
      { url: imageUrl("used"), bytes: 500 * 1024, createdAt: old },
      // Old and on no product: doesn't count.
      { url: imageUrl("orphan"), bytes: 900 * 1024, createdAt: old },
      // The store's logo: counts too.
      { url: logoUrl, kind: "logo", bytes: 200 * 1024, createdAt: old },
    ]);
    await db.insert(productImages).values({
      id: randomUUID(),
      productId: product.id,
      url: imageUrl("used"),
      fileId: usedId,
      position: 0,
    });
    await db
      .update(stores)
      .set({ logoUrl, logoFileId: logoId })
      .where(eq(stores.id, storeId));

    const usage = await send("GET", `/api/stores/${storeId}/plan-usage`);
    const body = (await usage.json()) as {
      data: { usage: { storageBytes: number } };
    };
    assert.equal(body.data.usage.storageBytes, 700 * 1024);

    const listed = await send("GET", `/api/stores/${storeId}/files?used=false`);
    assert.equal(listed.status, 200);
    const unused = (await listed.json()) as {
      data: { items: { url: string }[]; storageBytes: number };
    };
    assert.ok(
      unused.data.items.some((item) => item.url === imageUrl("orphan")),
    );
    assert.ok(!unused.data.items.some((item) => item.url === logoUrl));
    assert.equal(unused.data.storageBytes, 700 * 1024);

    const form = new FormData();
    form.set("kind", "product");
    form.set("storeId", storeId);
    const png = new Uint8Array(400 * 1024);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    form.set("file", new File([png], "foto.png", { type: "image/png" }));
    const uploaded = await app.request("/api/uploads", {
      method: "POST",
      headers: { origin, cookie: owner.cookie },
      body: form,
    });
    await expectLimit(uploaded, "storage");
  });
});
