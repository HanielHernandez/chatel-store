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
const { categories, productCategories, products, stores } = await import(
  "../src/db/schema/catalog.ts"
);
const { importItems, importJobs } = await import("../src/db/schema/imports.ts");

type NewItem = typeof importItems.$inferInsert;

const origin = "http://localhost:3001";
const password = "test-password-1";

async function databaseReady(): Promise<boolean> {
  try {
    await pool.query('select confirm_result from "import_jobs" limit 1');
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

describe("import review endpoints", {
  skip: ready ? false : "import tables are not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const categoryId = randomUUID();
  const storeId = randomUUID();
  const otherStoreId = randomUUID();
  const userIds: string[] = [];
  const owner = { id: "", cookie: "" };
  const other = { id: "", cookie: "" };
  const coffeeId = randomUUID();
  const foreignId = randomUUID();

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

  /** A job in review with the given items, in order. */
  async function reviewJob(
    items: Omit<NewItem, "id" | "jobId" | "position">[],
    status: "review" | "queued" = "review",
  ) {
    const jobId = randomUUID();
    await db.insert(importJobs).values({
      id: jobId,
      userId: owner.id,
      storeId,
      kind: "sheet",
      storageKey: `imports/${owner.id}/${jobId}/a.csv`,
      originalFilename: "a.csv",
      status,
      totalItems: items.length,
    });
    const itemIds = items.map(() => randomUUID());
    if (items.length > 0) {
      await db.insert(importItems).values(
        items.map((item, position) => ({
          ...item,
          id: itemIds[position] as string,
          jobId,
          position,
        })),
      );
    }
    return { jobId, itemIds };
  }

  function send(
    method: string,
    path: string,
    cookie: string,
    body?: unknown,
  ): Promise<Response> {
    return app.request(path, {
      method,
      headers: { origin, cookie, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  async function storeProducts() {
    return db.select().from(products).where(eq(products.storeId, storeId));
  }

  before(async () => {
    Object.assign(owner, await account("reviewer"));
    Object.assign(other, await account("intruder"));
    await db
      .insert(categories)
      .values({ id: categoryId, name: `Review ${stamp}` });
    for (const [id, ownerUserId] of [
      [storeId, owner.id],
      [otherStoreId, other.id],
    ] as const) {
      await db.insert(stores).values({
        id,
        name: `Review ${id.slice(0, 8)}`,
        slug: `review-${id.slice(0, 8)}`,
        email: `review-${id.slice(0, 8)}@chatel.test`,
        categoryId,
        ownerUserId,
      });
    }
    await db.insert(products).values([
      {
        id: coffeeId,
        storeId,
        name: "Café",
        description: "Original",
        price: 150,
        currency: "NIO",
        sku: "CAF-400",
        status: "ACTIVE",
        stock: 20,
      },
      { id: foreignId, storeId: otherStoreId, name: "Ajeno", sku: "AJ-1" },
    ]);
  });

  after(async () => {
    await db.delete(importJobs).where(inArray(importJobs.userId, userIds));
    await db
      .delete(products)
      .where(inArray(products.storeId, [storeId, otherStoreId]));
    await db
      .delete(productCategories)
      .where(inArray(productCategories.storeId, [storeId, otherStoreId]));
    await db.delete(stores).where(inArray(stores.id, [storeId, otherStoreId]));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.delete(user).where(inArray(user.id, userIds));
  });

  describe("PATCH /api/imports/:id/items/:itemId", () => {
    it("merges edited data and validates the item again", async () => {
      const { jobId, itemIds } = await reviewJob([
        {
          data: { name: "Sin precio", stock: 4 },
          valid: false,
          errors: [{ path: "price", message: "Falta el precio." }],
        },
      ]);
      const response = await send(
        "PATCH",
        `/api/imports/${jobId}/items/${itemIds[0]}`,
        owner.cookie,
        { data: { price: 50, currency: "NIO" } },
      );
      assert.equal(response.status, 200);
      const item = (
        (await response.json()) as {
          data: { data: unknown; valid: boolean; errors: unknown };
        }
      ).data;
      assert.deepEqual(item.data, {
        name: "Sin precio",
        stock: 4,
        price: 50,
        currency: "NIO",
      });
      assert.equal(item.valid, true);
      assert.equal(item.errors, null);

      const broken = await send(
        "PATCH",
        `/api/imports/${jobId}/items/${itemIds[0]}`,
        owner.cookie,
        { data: { name: null, price: -1 } },
      );
      const brokenItem = (
        (await broken.json()) as {
          data: { valid: boolean; errors: { path: string; message: string }[] };
        }
      ).data;
      assert.equal(brokenItem.valid, false);
      assert.deepEqual(brokenItem.errors.map((error) => error.path).sort(), [
        "name",
        "price",
      ]);
      assert.ok(
        brokenItem.errors.some((error) => error.message === "Falta el nombre."),
      );
    });

    it("rejects fields an owner cannot set, and empty edits", async () => {
      const { jobId, itemIds } = await reviewJob([
        { data: { name: "Uno", price: 1, currency: "NIO" }, valid: true },
      ]);
      const path = `/api/imports/${jobId}/items/${itemIds[0]}`;
      for (const body of [
        { data: { status: "ACTIVE" } },
        { data: { featured: true } },
        { valid: true },
        {},
      ]) {
        const response = await send("PATCH", path, owner.cookie, body);
        assert.equal(response.status, 400, JSON.stringify(body));
      }
    });

    it("requires an update to point at one of the store's products", async () => {
      const { jobId, itemIds } = await reviewJob([
        { data: { name: "Uno", price: 1, currency: "NIO" }, valid: true },
      ]);
      const path = `/api/imports/${jobId}/items/${itemIds[0]}`;

      const noMatch = await send("PATCH", path, owner.cookie, {
        action: "update",
      });
      assert.equal(noMatch.status, 400);
      assert.equal(
        ((await noMatch.json()) as { error: { code: string } }).error.code,
        "MATCH_REQUIRED",
      );

      const foreign = await send("PATCH", path, owner.cookie, {
        action: "update",
        matchedProductId: foreignId,
      });
      assert.equal(foreign.status, 400);

      const ok = await send("PATCH", path, owner.cookie, {
        action: "update",
        matchedProductId: coffeeId,
      });
      assert.equal(ok.status, 200);
      const item = (
        (await ok.json()) as {
          data: {
            action: string;
            matchedProductId: string;
            matchedProduct: { name: string };
          };
        }
      ).data;
      assert.equal(item.action, "update");
      assert.equal(item.matchedProductId, coffeeId);
      assert.equal(item.matchedProduct.name, "Café");

      const created = await send("PATCH", path, owner.cookie, {
        action: "create",
      });
      assert.equal(
        ((await created.json()) as { data: { matchedProductId: unknown } }).data
          .matchedProductId,
        null,
      );
    });

    it("flags a SKU another item of the import uses", async () => {
      const { jobId, itemIds } = await reviewJob([
        {
          data: { name: "A", price: 1, currency: "NIO", sku: "X-1" },
          valid: true,
        },
        {
          data: { name: "B", price: 1, currency: "NIO", sku: "Y-1" },
          valid: true,
        },
      ]);
      const response = await send(
        "PATCH",
        `/api/imports/${jobId}/items/${itemIds[1]}`,
        owner.cookie,
        { data: { sku: "x-1" } },
      );
      const item = (
        (await response.json()) as {
          data: { valid: boolean; errors: { path: string; message: string }[] };
        }
      ).data;
      assert.equal(item.valid, false);
      assert.match(item.errors[0]?.message ?? "", /producto 1 del archivo/);
    });

    it("clears and restores repeated-SKU flags on the other items", async () => {
      const readerNote = {
        path: "stock",
        message: "La existencia no puede ser negativa.",
      };
      const { jobId, itemIds } = await reviewJob([
        {
          data: { name: "A", price: 1, currency: "NIO", sku: "X-1" },
          valid: true,
        },
        {
          data: { name: "B", price: 1, currency: "NIO", sku: "x-1" },
          valid: false,
          errors: [
            readerNote,
            {
              path: "sku",
              message: "Este código ya aparece en el producto 1 del archivo.",
              code: "DUPLICATE_SKU",
            },
          ],
        },
      ]);
      const itemB = async () => {
        const [row] = await db
          .select()
          .from(importItems)
          .where(eq(importItems.id, itemIds[1] as string));
        return row;
      };
      const editA = (body: unknown) =>
        send(
          "PATCH",
          `/api/imports/${jobId}/items/${itemIds[0]}`,
          owner.cookie,
          body,
        );

      // A takes another SKU: B is no longer a repeat.
      assert.equal((await editA({ data: { sku: "Z-9" } })).status, 200);
      let b = await itemB();
      assert.equal(b?.valid, true);
      assert.deepEqual(b?.errors, [readerNote], "other errors are kept");

      // A takes it back: B is flagged again, A (first) is not.
      const response = await editA({ data: { sku: "X-1" } });
      const a = ((await response.json()) as { data: { valid: boolean } }).data;
      assert.equal(a.valid, true);
      b = await itemB();
      assert.equal(b?.valid, false);
      assert.equal(b?.errors?.length, 2);
      assert.equal(b?.errors?.[1]?.code, "DUPLICATE_SKU");

      // Skipping A clears the flag on B too.
      await editA({ action: "skip" });
      assert.equal((await itemB())?.valid, true);
    });

    it("hides other users' imports and refuses edits outside review", async () => {
      const { jobId, itemIds } = await reviewJob([
        { data: { name: "Uno" }, valid: false },
      ]);
      const path = `/api/imports/${jobId}/items/${itemIds[0]}`;
      const body = { data: { price: 1 } };

      assert.equal((await send("PATCH", path, other.cookie, body)).status, 404);
      assert.equal(
        (
          await send(
            "PATCH",
            `/api/imports/${jobId}/items/${randomUUID()}`,
            owner.cookie,
            body,
          )
        ).status,
        404,
      );

      const queued = await reviewJob([{ data: { name: "Dos" } }], "queued");
      const response = await send(
        "PATCH",
        `/api/imports/${queued.jobId}/items/${queued.itemIds[0]}`,
        owner.cookie,
        body,
      );
      assert.equal(response.status, 409);
    });
  });

  describe("POST /api/imports/:id/confirm", () => {
    it("creates and updates products, ignoring privileged fields, and completes the job", async () => {
      const { jobId, itemIds } = await reviewJob([
        {
          data: {
            name: "Té verde",
            price: 90,
            currency: "NIO",
            sku: "TE-1",
            stock: 3,
            status: "ACTIVE",
            featured: true,
            commission: 0,
            storeId: otherStoreId,
            user_id: other.id,
          },
          valid: true,
        },
        {
          data: {
            name: "Café molido",
            price: 180,
            currency: "NIO",
            sku: "CAF-400",
          },
          valid: true,
          action: "update",
          matchedProductId: coffeeId,
        },
        { data: { name: "Sin precio" }, valid: false },
        {
          data: { name: "Omitido", price: 1, currency: "NIO" },
          valid: true,
          action: "skip",
        },
      ]);
      // A draft the import updates becomes active too.
      await db
        .update(products)
        .set({ status: "DRAFT" })
        .where(eq(products.id, coffeeId));

      const response = await send(
        "POST",
        `/api/imports/${jobId}/confirm`,
        owner.cookie,
        {},
      );
      assert.equal(response.status, 200);
      assert.deepEqual((await response.json()) as unknown, {
        data: {
          created: 1,
          updated: 1,
          skipped: 1,
          invalid: 1,
          categoriesCreated: 0,
        },
      });

      const [tea] = await db
        .select()
        .from(products)
        .where(and(eq(products.storeId, storeId), eq(products.sku, "TE-1")));
      assert.ok(tea);
      assert.equal(tea.name, "Té verde");
      assert.equal(tea.price, 90);
      assert.equal(tea.status, "ACTIVE", "confirmed products are active");
      assert.equal(tea.stock, 3);
      assert.equal(
        (
          await db
            .select()
            .from(products)
            .where(eq(products.storeId, otherStoreId))
        ).length,
        1,
        "nothing written to another store",
      );

      const [coffee] = await db
        .select()
        .from(products)
        .where(eq(products.id, coffeeId));
      assert.equal(coffee?.name, "Café molido");
      assert.equal(coffee?.price, 180);
      assert.equal(coffee?.description, "Original", "missing values kept");
      assert.equal(coffee?.status, "ACTIVE", "an updated draft becomes active");
      assert.equal(coffee?.stock, 20, "stock kept when the item has none");

      const [job] = await db
        .select()
        .from(importJobs)
        .where(eq(importJobs.id, jobId));
      assert.equal(job?.status, "completed");

      const detail = await send("GET", `/api/imports/${jobId}`, owner.cookie);
      const shown = (
        (await detail.json()) as {
          data: {
            confirmResult: unknown;
            items: { matchedProduct: unknown }[];
          };
        }
      ).data;
      assert.deepEqual(shown.confirmResult, {
        created: 1,
        updated: 1,
        skipped: 1,
        invalid: 1,
        categoriesCreated: 0,
      });
      assert.deepEqual(shown.items[1]?.matchedProduct, {
        id: coffeeId,
        name: "Café molido",
        sku: "CAF-400",
        category: null,
      });

      // Edits are closed once confirmed.
      const edit = await send(
        "PATCH",
        `/api/imports/${jobId}/items/${itemIds[2]}`,
        owner.cookie,
        { data: { price: 1 } },
      );
      assert.equal(edit.status, 409);
    });

    it("is idempotent: repeated and simultaneous confirms create nothing twice", async () => {
      const { jobId } = await reviewJob([
        {
          data: { name: "Rosquillas", price: 95, currency: "NIO" },
          valid: true,
        },
        { data: { name: "Cajeta", price: 40, currency: "NIO" }, valid: true },
      ]);
      const before = (await storeProducts()).length;
      const path = `/api/imports/${jobId}/confirm`;

      const responses = await Promise.all([
        send("POST", path, owner.cookie, {}),
        send("POST", path, owner.cookie, {}),
      ]);
      const again = await send("POST", path, owner.cookie, {});

      for (const response of [...responses, again]) {
        assert.equal(response.status, 200);
        assert.deepEqual(((await response.json()) as { data: unknown }).data, {
          created: 2,
          updated: 0,
          skipped: 0,
          invalid: 0,
          categoriesCreated: 0,
        });
      }
      assert.equal((await storeProducts()).length, before + 2);
    });

    it("confirms only the chosen items", async () => {
      const { jobId, itemIds } = await reviewJob([
        { data: { name: "Elegido", price: 1, currency: "NIO" }, valid: true },
        {
          data: { name: "No elegido", price: 1, currency: "NIO" },
          valid: true,
        },
      ]);

      const unknown = await send(
        "POST",
        `/api/imports/${jobId}/confirm`,
        owner.cookie,
        { itemIds: [randomUUID()] },
      );
      assert.equal(unknown.status, 400);

      const response = await send(
        "POST",
        `/api/imports/${jobId}/confirm`,
        owner.cookie,
        { itemIds: [itemIds[0]] },
      );
      assert.deepEqual(((await response.json()) as { data: unknown }).data, {
        created: 1,
        updated: 0,
        skipped: 1,
        invalid: 0,
        categoriesCreated: 0,
      });
      const names = (await storeProducts()).map((product) => product.name);
      assert.ok(names.includes("Elegido"));
      assert.ok(!names.includes("No elegido"));
    });

    it("refuses SKU conflicts and writes nothing", async () => {
      const { jobId } = await reviewJob([
        {
          data: { name: "Nuevo", price: 1, currency: "NIO", sku: "NEW-9" },
          valid: true,
        },
        {
          data: { name: "Choca", price: 1, currency: "NIO", sku: "caf-400" },
          valid: true,
        },
      ]);
      const before = (await storeProducts()).length;
      const response = await send(
        "POST",
        `/api/imports/${jobId}/confirm`,
        owner.cookie,
        {},
      );
      assert.equal(response.status, 409);
      const body = (await response.json()) as {
        error: { code: string; details: { items: { message: string }[] } };
      };
      assert.equal(body.error.code, "IMPORT_CONFLICTS");
      assert.match(
        body.error.details.items[0]?.message ?? "",
        /CAF-400|caf-400/,
      );
      assert.equal((await storeProducts()).length, before);

      const [job] = await db
        .select()
        .from(importJobs)
        .where(eq(importJobs.id, jobId));
      assert.equal(job?.status, "review");
    });

    it("refuses an update whose product was deleted", async () => {
      const goneId = randomUUID();
      await db.insert(products).values({
        id: goneId,
        storeId,
        name: "Borrado",
        deletedAt: new Date(),
      });
      const { jobId } = await reviewJob([
        {
          data: { name: "Borrado", price: 1, currency: "NIO" },
          valid: true,
          action: "update",
          matchedProductId: goneId,
        },
      ]);
      const response = await send(
        "POST",
        `/api/imports/${jobId}/confirm`,
        owner.cookie,
        {},
      );
      assert.equal(response.status, 409);
    });

    it("hides other users' imports and refuses jobs not in review", async () => {
      const { jobId } = await reviewJob([]);
      assert.equal(
        (await send("POST", `/api/imports/${jobId}/confirm`, other.cookie, {}))
          .status,
        404,
      );

      const queued = await reviewJob([], "queued");
      assert.equal(
        (
          await send(
            "POST",
            `/api/imports/${queued.jobId}/confirm`,
            owner.cookie,
            {},
          )
        ).status,
        409,
      );
    });
  });
  describe("categories", () => {
    async function storeCategories() {
      return db
        .select()
        .from(productCategories)
        .where(eq(productCategories.storeId, storeId));
    }

    it("shows whether a category exists and when an update would change one", async () => {
      const drinksId = randomUUID();
      const pastryId = randomUUID();
      await db.insert(productCategories).values([
        { id: drinksId, storeId, name: "Bebidas show" },
        { id: pastryId, storeId, name: "Pan show" },
      ]);
      const productId = randomUUID();
      await db.insert(products).values({
        id: productId,
        storeId,
        name: "Jugo show",
        categoryId: pastryId,
      });
      const { jobId } = await reviewJob([
        {
          data: {
            name: "Jugo show",
            price: 30,
            currency: "NIO",
            category: "bebidas SHOW",
          },
          valid: true,
          action: "update",
          matchedProductId: productId,
        },
        {
          data: {
            name: "Nuevo show",
            price: 1,
            currency: "NIO",
            category: "Postres show",
          },
          valid: true,
        },
        { data: { name: "Sin show", price: 1, currency: "NIO" }, valid: true },
      ]);
      const response = await send("GET", `/api/imports/${jobId}`, owner.cookie);
      assert.equal(response.status, 200);
      const items = (
        (await response.json()) as {
          data: {
            items: {
              categoryStatus: string | null;
              categoryChange: unknown;
              matchedProduct: { category: string | null } | null;
            }[];
          };
        }
      ).data.items;
      assert.deepEqual(
        items.map((item) => item.categoryStatus),
        ["existing", "new", null],
      );
      assert.equal(items[0]?.matchedProduct?.category, "Pan show");
      assert.deepEqual(items[0]?.categoryChange, {
        from: "Pan show",
        to: "bebidas SHOW",
      });
      assert.equal(items[1]?.categoryChange, null);
    });

    it("clears a category edited to blank", async () => {
      const { jobId, itemIds } = await reviewJob([
        {
          data: { name: "Blanco", price: 1, currency: "NIO", category: "Algo" },
          valid: true,
        },
      ]);
      const response = await send(
        "PATCH",
        `/api/imports/${jobId}/items/${itemIds[0]}`,
        owner.cookie,
        { data: { category: "   " } },
      );
      assert.equal(response.status, 200);
      const item = (
        (await response.json()) as {
          data: { data: Record<string, unknown>; valid: boolean };
        }
      ).data;
      assert.equal(item.data.category, null);
      assert.equal(item.valid, true);
    });

    it("creates missing categories once, reuses existing ones, and overwrites on update", async () => {
      const drinksId = randomUUID();
      const oldId = randomUUID();
      await db.insert(productCategories).values([
        { id: drinksId, storeId, name: "Café y bebidas" },
        { id: oldId, storeId, name: "Viejos" },
      ]);
      const movedId = randomUUID();
      const keptId = randomUUID();
      await db.insert(products).values([
        {
          id: movedId,
          storeId,
          name: "Mover",
          sku: "MOV-1",
          categoryId: oldId,
        },
        {
          id: keptId,
          storeId,
          name: "Mantener",
          sku: "KEEP-1",
          categoryId: oldId,
        },
      ]);
      const { jobId } = await reviewJob([
        {
          data: {
            name: "Capuchino",
            price: 60,
            currency: "NIO",
            category: "cafe Y BEBIDAS",
          },
          valid: true,
        },
        {
          data: {
            name: "Flan",
            price: 50,
            currency: "NIO",
            category: "Postres nuevos",
          },
          valid: true,
        },
        {
          data: {
            name: "Quesillo",
            price: 70,
            currency: "NIO",
            category: "postres NUEVOS",
          },
          valid: true,
        },
        {
          data: {
            name: "Mover",
            price: 10,
            currency: "NIO",
            sku: "MOV-1",
            category: "Postres nuevos",
          },
          valid: true,
          action: "update",
          matchedProductId: movedId,
        },
        {
          data: { name: "Mantener", price: 10, currency: "NIO", sku: "KEEP-1" },
          valid: true,
          action: "update",
          matchedProductId: keptId,
        },
      ]);

      const response = await send(
        "POST",
        `/api/imports/${jobId}/confirm`,
        owner.cookie,
        {},
      );
      assert.equal(response.status, 200);
      const result = (
        (await response.json()) as {
          data: { created: number; updated: number; categoriesCreated: number };
        }
      ).data;
      assert.equal(result.created, 3);
      assert.equal(result.updated, 2);
      assert.equal(result.categoriesCreated, 1);

      const created = (await storeCategories()).filter(
        (category) => category.name.toLowerCase() === "postres nuevos",
      );
      assert.equal(created.length, 1, "one category per name");
      assert.equal(created[0]?.name, "Postres nuevos", "first spelling kept");
      const dessertsId = created[0]?.id;

      const byName = new Map(
        (await storeProducts()).map((product) => [
          product.name,
          product.categoryId,
        ]),
      );
      assert.equal(byName.get("Capuchino"), drinksId, "existing reused");
      assert.equal(byName.get("Flan"), dessertsId);
      assert.equal(byName.get("Quesillo"), dessertsId);
      assert.equal(byName.get("Mover"), dessertsId, "overwritten");
      assert.equal(
        byName.get("Mantener"),
        oldId,
        "kept when the file names none",
      );
    });
  });
});
