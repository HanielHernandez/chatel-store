import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { asc, eq, inArray } from "drizzle-orm";

process.env.NODE_ENV = "test";

const { app } = await import("../src/app.ts");
const { auth } = await import("../src/auth/auth.ts");
const { ROLES } = await import("../src/auth/roles.ts");
const { db, pool } = await import("../src/db/client.ts");
const { user } = await import("../src/db/schema/auth.ts");
const { categories, productCategories, productVariants, products, stores } =
  await import("../src/db/schema/catalog.ts");
const { importItems, importJobs } = await import("../src/db/schema/imports.ts");
const { ownerSubscriptions, plans } = await import("../src/db/schema/plans.ts");

type NewItem = typeof importItems.$inferInsert;

const origin = "http://localhost:3001";
const password = "test-password-1";

async function databaseReady(): Promise<boolean> {
  try {
    await pool.query(
      'select group_id, variant_name from "import_items" limit 1',
    );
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

type ItemBody = {
  id: string;
  data: Record<string, unknown>;
  valid: boolean;
  errors: { path: string; message: string }[] | null;
  action: string;
  matchedProductId: string | null;
  groupId: string | null;
  variantName: string | null;
};

describe("import variants", {
  skip: ready ? false : "import variant columns are not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const categoryId = randomUUID();
  const storeId = randomUUID();
  const planId = `variants-${stamp}`;
  const owner = { id: "", cookie: "" };
  const existingId = randomUUID();
  const existingVariantId = randomUUID();

  const coffee = (
    size: string,
    price: number,
  ): Omit<NewItem, "id" | "jobId" | "position"> => ({
    data: { name: `Café Las Flores ${size}`, price, currency: "NIO" },
    valid: true,
  });

  async function reviewJob(
    items: Omit<NewItem, "id" | "jobId" | "position">[],
  ) {
    const jobId = randomUUID();
    await db.insert(importJobs).values({
      id: jobId,
      userId: owner.id,
      storeId,
      kind: "image",
      storageKey: `imports/${owner.id}/${jobId}/a.png`,
      originalFilename: "a.png",
      status: "review",
      totalItems: items.length,
    });
    const itemIds = items.map(() => randomUUID());
    await db.insert(importItems).values(
      items.map((item, position) => ({
        ...item,
        id: itemIds[position] as string,
        jobId,
        position,
      })),
    );
    return { jobId, itemIds };
  }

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

  async function items(response: Response): Promise<ItemBody[]> {
    assert.equal(response.status, 200, await response.clone().text());
    return ((await response.json()) as { data: { items: ItemBody[] } }).data
      .items;
  }

  before(async () => {
    await db.insert(plans).values({
      id: planId,
      name: "Variantes",
      price: 100,
      maxProducts: 20,
      maxVariantsPerProduct: 3,
    });
    const email = `variants-${stamp}@chatel.test`;
    const created = await auth.api.createUser({
      body: { email, password, name: "Variantes", role: ROLES.BUSINESS_OWNER },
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
      .values({ id: categoryId, name: `Variants ${stamp}` });
    await db.insert(stores).values({
      id: storeId,
      name: `Variants ${stamp}`,
      slug: `variants-${stamp}`,
      email: `variants-${stamp}@chatel.test`,
      categoryId,
      ownerUserId: owner.id,
    });
    await db.insert(products).values({
      id: existingId,
      storeId,
      name: "Café Presto",
      price: 100,
      currency: "NIO",
      status: "ACTIVE",
    });
    await db.insert(productVariants).values({
      id: existingVariantId,
      productId: existingId,
      name: "250 g",
      price: 100,
      stock: 3,
      position: 0,
    });
  });

  after(async () => {
    await db.delete(importJobs).where(eq(importJobs.userId, owner.id));
    await db.delete(products).where(eq(products.storeId, storeId));
    await db
      .delete(productCategories)
      .where(eq(productCategories.storeId, storeId));
    await db.delete(stores).where(eq(stores.id, storeId));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db
      .delete(ownerSubscriptions)
      .where(eq(ownerSubscriptions.userId, owner.id));
    await db.delete(plans).where(eq(plans.id, planId));
    await db.delete(user).where(inArray(user.id, [owner.id]));
  });

  it("groups items by hand, shares product fields and separates them again", async () => {
    const { jobId, itemIds } = await reviewJob([
      coffee("250 g", 120),
      { data: { name: "Té verde", price: 80, currency: "NIO" }, valid: true },
      coffee("500 g", 220),
      coffee("1 kg", 400),
    ]);
    const [a, tea, b, c] = itemIds as [string, string, string, string];

    let rows = await items(
      await send("POST", `/api/imports/${jobId}/groups`, {
        itemIds: [c, a, b],
      }),
    );
    const grouped = rows.filter((row) => row.groupId !== null);
    assert.equal(grouped.length, 3);
    assert.equal(new Set(grouped.map((row) => row.groupId)).size, 1);
    assert.deepEqual(
      grouped.map((row) => [row.data.name, row.variantName, row.valid]),
      [
        ["Café Las Flores", "250 g", true],
        ["Café Las Flores", "500 g", true],
        ["Café Las Flores", "1 kg", true],
      ],
    );

    // A product field edited on one item reaches the whole group; a price
    // stays on its own variant.
    const edited = await send("PATCH", `/api/imports/${jobId}/items/${b}`, {
      data: { category: "Café", price: 230 },
    });
    assert.equal(edited.status, 200);
    rows = await items(await send("GET", `/api/imports/${jobId}`));
    assert.deepEqual(
      rows.map((row) => [row.data.category ?? null, row.data.price]),
      [
        ["Café", 120],
        [null, 80],
        ["Café", 230],
        ["Café", 400],
      ],
    );

    // A repeated variant name is flagged, and fixing it clears the flag.
    const repeated = (
      (await (
        await send("PATCH", `/api/imports/${jobId}/items/${c}`, {
          variantName: "250G",
        })
      ).json()) as { data: ItemBody }
    ).data;
    assert.equal(repeated.valid, false);
    assert.match(repeated.errors?.[0]?.message ?? "", /ya tiene este nombre/);
    const fixed = (
      (await (
        await send("PATCH", `/api/imports/${jobId}/items/${c}`, {
          variantName: "1 kg",
        })
      ).json()) as { data: ItemBody }
    ).data;
    assert.equal(fixed.valid, true);

    // Separating one item puts its size back in its name.
    rows = await items(
      await send("POST", `/api/imports/${jobId}/ungroup`, { itemIds: [c] }),
    );
    const separated = rows.find((row) => row.id === c);
    assert.equal(separated?.groupId, null);
    assert.equal(separated?.data.name, "Café Las Flores 1 kg");
    assert.equal(rows.filter((row) => row.groupId !== null).length, 2);

    // Separating one of the last two dissolves the group.
    rows = await items(
      await send("POST", `/api/imports/${jobId}/ungroup`, { itemIds: [a] }),
    );
    assert.ok(rows.every((row) => row.groupId === null));
    assert.deepEqual(
      rows.map((row) => row.data.name),
      [
        "Café Las Flores 250 g",
        "Té verde",
        "Café Las Flores 500 g",
        "Café Las Flores 1 kg",
      ],
    );
    assert.ok(tea);
  });

  it("refuses grouping one item or items of another job", async () => {
    const { jobId, itemIds } = await reviewJob([coffee("250 g", 120)]);
    const other = await reviewJob([coffee("500 g", 220)]);
    const one = await send("POST", `/api/imports/${jobId}/groups`, {
      itemIds: [itemIds[0]],
    });
    assert.equal(one.status, 400);
    const foreign = await send("POST", `/api/imports/${jobId}/groups`, {
      itemIds: [itemIds[0], other.itemIds[0]],
    });
    assert.equal(foreign.status, 400);
  });

  it("confirms a group as one product with a variant per item", async () => {
    const groupId = randomUUID();
    const { jobId } = await reviewJob([
      {
        data: {
          name: "Café Las Flores",
          price: 220,
          currency: "NIO",
          category: "Café",
        },
        valid: true,
        groupId,
        variantName: "500 g",
      },
      {
        data: {
          name: "Café Las Flores",
          price: 120,
          currency: "NIO",
          category: "Café",
          stock: 4,
        },
        valid: true,
        groupId,
        variantName: "250 g",
      },
      { data: { name: "Té verde", price: 80, currency: "NIO" }, valid: true },
    ]);
    const response = await send("POST", `/api/imports/${jobId}/confirm`, {});
    assert.equal(response.status, 200, await response.clone().text());
    const result = ((await response.json()) as { data: Record<string, number> })
      .data;
    assert.equal(result.created, 2);
    assert.equal(result.variants, 2);

    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.name, "Café Las Flores"));
    assert.ok(product);
    assert.equal(product.storeId, storeId);
    assert.equal(product.price, 120, "the lowest variant price");
    assert.equal(product.stock, null);
    assert.equal(product.status, "ACTIVE");
    const variants = await db
      .select()
      .from(productVariants)
      .where(eq(productVariants.productId, product.id))
      .orderBy(asc(productVariants.position));
    assert.deepEqual(
      variants.map((v) => [v.name, v.price, v.stock, v.position]),
      [
        ["500 g", 220, null, 0],
        ["250 g", 120, 4, 1],
      ],
    );
  });

  it("merges a group into the product it updates, keeping other variants", async () => {
    const groupId = randomUUID();
    const { jobId } = await reviewJob(
      [
        ["250 G", 110],
        ["500 g", 200],
      ].map(([size, price]) => ({
        data: { name: "Café Presto", price, currency: "NIO" },
        valid: true,
        groupId,
        variantName: size as string,
        action: "update" as const,
        matchedProductId: existingId,
      })),
    );
    const response = await send("POST", `/api/imports/${jobId}/confirm`, {});
    assert.equal(response.status, 200, await response.clone().text());
    const result = ((await response.json()) as { data: Record<string, number> })
      .data;
    assert.equal(result.updated, 1);
    assert.equal(result.created, 0);

    const variants = await db
      .select()
      .from(productVariants)
      .where(eq(productVariants.productId, existingId))
      .orderBy(asc(productVariants.position));
    assert.deepEqual(
      variants.map((v) => [
        v.id === existingVariantId,
        v.name,
        v.price,
        v.stock,
      ]),
      [
        [true, "250 g", 110, null],
        [false, "500 g", 200, null],
      ],
    );
    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, existingId));
    assert.equal(product?.price, 110);
  });

  it("refuses a group with more variants than the plan allows", async () => {
    const groupId = randomUUID();
    const { jobId } = await reviewJob(
      ["100 g", "250 g", "500 g", "1 kg"].map((size, index) => ({
        data: { name: "Café Grande", price: 100 + index, currency: "NIO" },
        valid: true,
        groupId,
        variantName: size,
      })),
    );
    const response = await send("POST", `/api/imports/${jobId}/confirm`, {});
    assert.equal(response.status, 409);
    const body = (await response.json()) as {
      error: { code: string; message: string };
    };
    assert.equal(body.error.code, "PLAN_LIMIT_REACHED");
    assert.match(body.error.message, /“Café Grande” tendría 4 variantes/);
    const made = await db
      .select()
      .from(products)
      .where(eq(products.name, "Café Grande"));
    assert.equal(made.length, 0);
  });

  it("writes a group with one valid item left as a product of its own", async () => {
    const groupId = randomUUID();
    const { jobId } = await reviewJob([
      {
        data: { name: "Café Solo", price: 120, currency: "NIO" },
        valid: true,
        groupId,
        variantName: "250 g",
      },
      {
        data: { name: "Café Solo", currency: "NIO" },
        valid: false,
        groupId,
        variantName: "500 g",
      },
    ]);
    const response = await send("POST", `/api/imports/${jobId}/confirm`, {});
    assert.equal(response.status, 200);
    const result = ((await response.json()) as { data: Record<string, number> })
      .data;
    assert.equal(result.created, 1);
    assert.equal(result.invalid, 1);
    const [made] = await db
      .select()
      .from(products)
      .where(eq(products.name, "Café Solo 250 g"));
    assert.ok(made);
  });
});
