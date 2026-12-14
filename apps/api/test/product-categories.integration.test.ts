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
const { categories, productCategories, products, stores } = await import(
  "../src/db/schema/catalog.ts"
);

const origin = "http://localhost:3001";
const password = "test-password-1";

async function databaseReady(): Promise<boolean> {
  try {
    await pool.query('select category_id from "product" limit 1');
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

type Category = { id: string; name: string; productCount: number };
type Product = {
  id: string;
  categoryId: string | null;
  categoryName: string | null;
};

describe("product categories", {
  skip: ready ? false : "product categories are not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const storeCategoryId = randomUUID();
  const storeId = randomUUID();
  const otherStoreId = randomUUID();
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

  async function data<T>(response: Response): Promise<T> {
    return ((await response.json()) as { data: T }).data;
  }

  async function createCategory(
    name: string,
    id = storeId,
    cookie = owner.cookie,
  ) {
    return send("POST", `/api/stores/${id}/product-categories`, cookie, {
      name,
    });
  }

  before(async () => {
    Object.assign(owner, await account("cat-owner"));
    Object.assign(other, await account("cat-other"));
    await db
      .insert(categories)
      .values({ id: storeCategoryId, name: `Product categories ${stamp}` });
    for (const [id, ownerUserId] of [
      [storeId, owner.id],
      [otherStoreId, other.id],
    ] as const) {
      await db.insert(stores).values({
        id,
        name: `Cat ${id.slice(0, 8)}`,
        slug: `cat-${id.slice(0, 8)}`,
        email: `cat-${id.slice(0, 8)}@chatel.test`,
        categoryId: storeCategoryId,
        ownerUserId,
        status: "ACTIVE",
      });
    }
  });

  after(async () => {
    await db
      .delete(products)
      .where(inArray(products.storeId, [storeId, otherStoreId]));
    await db
      .delete(productCategories)
      .where(inArray(productCategories.storeId, [storeId, otherStoreId]));
    await db.delete(stores).where(inArray(stores.id, [storeId, otherStoreId]));
    await db.delete(categories).where(eq(categories.id, storeCategoryId));
    await db.delete(user).where(inArray(user.id, userIds));
  });

  it("creates a category and refuses the same name in another case or accent", async () => {
    const created = await createCategory("  Café ");
    assert.equal(created.status, 201);
    assert.equal((await data<Category>(created)).name, "Café");

    for (const name of ["café", "CAFE"]) {
      const repeated = await createCategory(name);
      assert.equal(repeated.status, 409, name);
    }
    assert.equal((await createCategory("")).status, 400);
  });

  it("lets only the store's owner list and create its categories", async () => {
    assert.equal(
      (await createCategory("Intrusa", storeId, other.cookie)).status,
      403,
    );
    assert.equal(
      (
        await send(
          "GET",
          `/api/stores/${storeId}/product-categories`,
          other.cookie,
        )
      ).status,
      403,
    );
    // The same name is fine in another store.
    assert.equal(
      (await createCategory("Café", otherStoreId, other.cookie)).status,
      201,
    );
  });

  it("assigns a category to a product, and only one of the same store", async () => {
    const drinks = await data<Category>(await createCategory("Bebidas"));
    const foreign = await data<Category>(
      await createCategory("Ajena", otherStoreId, other.cookie),
    );

    const created = await send(
      "POST",
      `/api/stores/${storeId}/products`,
      owner.cookie,
      {
        name: "Jugo",
        categoryId: drinks.id,
      },
    );
    assert.equal(created.status, 201);
    const product = await data<Product>(created);
    assert.equal(product.categoryId, drinks.id);
    assert.equal(product.categoryName, "Bebidas");

    const refused = await send(
      "PATCH",
      `/api/products/${product.id}`,
      owner.cookie,
      {
        categoryId: foreign.id,
      },
    );
    assert.equal(refused.status, 400);
    const body = (await refused.json()) as {
      error: { details: { fieldErrors: Record<string, string[]> } };
    };
    assert.ok(body.error.details.fieldErrors.categoryId);

    const cleared = await send(
      "PATCH",
      `/api/products/${product.id}`,
      owner.cookie,
      {
        categoryId: null,
      },
    );
    assert.equal((await data<Product>(cleared)).categoryName, null);
  });

  it("filters products by category and counts them per category", async () => {
    const snacks = await data<Category>(await createCategory("Snacks"));
    for (const name of ["Papas", "Maní"]) {
      await send("POST", `/api/stores/${storeId}/products`, owner.cookie, {
        name,
        categoryId: snacks.id,
      });
    }
    await send("POST", `/api/stores/${storeId}/products`, owner.cookie, {
      name: "Sin categoría",
    });

    const page = await data<{ items: Product[]; total: number }>(
      await send(
        "GET",
        `/api/stores/${storeId}/products?categoryId=${snacks.id}`,
        owner.cookie,
      ),
    );
    assert.equal(page.total, 2);
    assert.ok(page.items.every((item) => item.categoryName === "Snacks"));

    const list = await data<Category[]>(
      await send(
        "GET",
        `/api/stores/${storeId}/product-categories`,
        owner.cookie,
      ),
    );
    assert.equal(
      list.find((category) => category.id === snacks.id)?.productCount,
      2,
    );
  });

  it("renames a category, and deleting one leaves its products without it", async () => {
    const tools = await data<Category>(await createCategory("Herramientas"));
    const product = await data<Product>(
      await send("POST", `/api/stores/${storeId}/products`, owner.cookie, {
        name: "Martillo",
        categoryId: tools.id,
      }),
    );

    assert.equal(
      (
        await send(
          "PATCH",
          `/api/product-categories/${tools.id}`,
          other.cookie,
          {
            name: "Robada",
          },
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await send(
          "PATCH",
          `/api/product-categories/${tools.id}`,
          owner.cookie,
          {
            name: "bebidas",
          },
        )
      ).status,
      409,
      "name of another category",
    );
    const renamed = await send(
      "PATCH",
      `/api/product-categories/${tools.id}`,
      owner.cookie,
      {
        name: "Ferretería",
      },
    );
    assert.equal((await data<Category>(renamed)).name, "Ferretería");

    assert.equal(
      (
        await send(
          "DELETE",
          `/api/product-categories/${tools.id}`,
          owner.cookie,
        )
      ).status,
      200,
    );
    const after = await data<Product>(
      await send("GET", `/api/products/${product.id}`, owner.cookie),
    );
    assert.equal(after.categoryId, null);
    // The name is free again.
    assert.equal((await createCategory("Ferretería")).status, 201);
  });
  it("shows anyone only active products, and only categories that have some", async () => {
    const shop = await data<Category>(await createCategory("Vitrina"));
    const hidden = await data<Category>(
      await createCategory("Solo borradores"),
    );
    await db.insert(products).values([
      {
        id: randomUUID(),
        storeId,
        name: "b visible",
        price: 20,
        currency: "NIO",
        status: "ACTIVE",
        categoryId: shop.id,
      },
      {
        id: randomUUID(),
        storeId,
        name: "A visible",
        price: 10,
        currency: "USD",
        status: "ACTIVE",
        categoryId: shop.id,
      },
      {
        id: randomUUID(),
        storeId,
        name: "Borrador",
        status: "DRAFT",
        categoryId: hidden.id,
      },
      {
        id: randomUUID(),
        storeId,
        name: "Archivado",
        price: 5,
        currency: "NIO",
        status: "ARCHIVED",
        categoryId: shop.id,
      },
      {
        id: randomUUID(),
        storeId,
        name: "Borrado",
        price: 5,
        currency: "NIO",
        status: "ACTIVE",
        categoryId: shop.id,
        deletedAt: new Date(),
      },
    ]);

    const categoriesResponse = await app.request(
      `/api/stores/${storeId}/catalog/categories`,
    );
    assert.equal(categoriesResponse.status, 200);
    const listed = await data<Category[]>(categoriesResponse);
    assert.deepEqual(
      listed.map((category) => [category.name, category.productCount]),
      [["Vitrina", 2]],
    );

    const page = await data<{
      items: { name: string; price: number | null; currency: string | null }[];
      total: number;
    }>(
      await app.request(
        `/api/stores/${storeId}/catalog/products?categoryId=${shop.id}`,
      ),
    );
    assert.equal(page.total, 2);
    assert.deepEqual(
      page.items.map((item) => item.name),
      ["A visible", "b visible"],
      "by name, ignoring case",
    );
    assert.deepEqual(Object.keys(page.items[0] ?? {}).sort(), [
      "categoryId",
      "currency",
      "id",
      "imageUrl",
      "name",
      "price",
      "soldOut",
    ]);

    const all = await data<{ items: { name: string }[] }>(
      await app.request(`/api/stores/${storeId}/catalog/products`),
    );
    assert.ok(
      all.items.every(
        (item) => !["Borrador", "Archivado", "Borrado"].includes(item.name),
      ),
    );
    assert.equal(
      (await app.request(`/api/stores/${randomUUID()}/catalog/products`))
        .status,
      404,
    );
  });
  it("sorts the public catalog by name, creation, update or price", async () => {
    const sorted = await data<Category>(await createCategory("Orden"));
    const at = (minutes: number) => new Date(Date.UTC(2026, 0, 1, 0, minutes));
    await db.insert(products).values([
      {
        id: randomUUID(),
        storeId,
        name: "Caro",
        price: 300,
        currency: "NIO",
        status: "ACTIVE",
        categoryId: sorted.id,
        createdAt: at(1),
        updatedAt: at(9),
      },
      {
        id: randomUUID(),
        storeId,
        name: "barato",
        price: 5,
        currency: "NIO",
        status: "ACTIVE",
        categoryId: sorted.id,
        createdAt: at(3),
        updatedAt: at(4),
      },
      {
        id: randomUUID(),
        storeId,
        name: "Medio",
        price: 50,
        currency: "NIO",
        status: "ACTIVE",
        categoryId: sorted.id,
        createdAt: at(2),
        updatedAt: at(5),
      },
    ]);
    const names = async (sort: string) =>
      (
        await data<{ items: { name: string }[] }>(
          await app.request(
            `/api/stores/${storeId}/catalog/products?categoryId=${sorted.id}&sort=${sort}`,
          ),
        )
      ).items.map((item) => item.name);

    assert.deepEqual(await names("name"), ["barato", "Caro", "Medio"]);
    assert.deepEqual(await names("newest"), ["barato", "Medio", "Caro"]);
    assert.deepEqual(await names("updated"), ["Caro", "Medio", "barato"]);
    assert.deepEqual(await names("price_asc"), ["barato", "Medio", "Caro"]);
    assert.deepEqual(await names("price_desc"), ["Caro", "Medio", "barato"]);
    assert.equal(
      (
        await app.request(
          `/api/stores/${storeId}/catalog/products?sort=cheapest`,
        )
      ).status,
      400,
    );
  });
  it("searches the catalog with typos, and counts matches per category", async () => {
    const drinks = await data<Category>(await createCategory("Bebidas frías"));
    const snacks = await data<Category>(await createCategory("Bocadillos"));
    const smoothie = randomUUID();
    await db.insert(products).values([
      {
        id: smoothie,
        storeId,
        name: "Batido de fresa",
        price: 90,
        currency: "NIO",
        status: "ACTIVE",
        categoryId: drinks.id,
      },
      {
        id: randomUUID(),
        storeId,
        name: "Café helado",
        price: 70,
        currency: "NIO",
        status: "ACTIVE",
        categoryId: drinks.id,
      },
      {
        id: randomUUID(),
        storeId,
        name: "Galleta de fresa",
        sku: "GAL-77",
        price: 25,
        currency: "NIO",
        status: "ACTIVE",
        categoryId: snacks.id,
      },
      {
        id: randomUUID(),
        storeId,
        name: "Fresa en borrador",
        status: "DRAFT",
        categoryId: snacks.id,
      },
      // Another store's product never shows in this store's catalog.
      {
        id: randomUUID(),
        storeId: otherStoreId,
        name: "Fresa ajena",
        price: 10,
        currency: "NIO",
        status: "ACTIVE",
      },
    ]);

    type Result = {
      items: { id: string; name: string }[];
      total: number;
      facets: { total: number; categories: Record<string, number> };
    };
    const search = async (query: string) =>
      data<Result>(
        await app.request(`/api/stores/${storeId}/catalog/products?${query}`),
      );

    const typo = await search("q=fersa&sort=name");
    assert.deepEqual(
      typo.items.map((item) => item.name),
      ["Batido de fresa", "Galleta de fresa"],
      "a typo still matches, only active products of this store",
    );
    assert.equal(typo.facets.total, 2);
    assert.deepEqual(typo.facets.categories, {
      [drinks.id]: 1,
      [snacks.id]: 1,
    });

    const inSnacks = await search(`q=fresa&categoryId=${snacks.id}`);
    assert.deepEqual(
      inSnacks.items.map((item) => item.name),
      ["Galleta de fresa"],
    );
    assert.equal(inSnacks.total, 1);
    assert.equal(
      inSnacks.facets.total,
      2,
      "counts ignore the selected category",
    );

    assert.deepEqual(
      (await search("q=cafe")).items.map((item) => item.name),
      ["Café helado"],
      "accents do not matter",
    );
    assert.deepEqual(
      (await search("q=GAL-77")).items.map((item) => item.name),
      ["Galleta de fresa"],
      "finds a SKU",
    );

    // Changes reach the index: archiving hides the product, and a renamed
    // category is searchable under its new name.
    await db
      .update(products)
      .set({ status: "ARCHIVED" })
      .where(eq(products.id, smoothie));
    const renamed = await send(
      "PATCH",
      `/api/product-categories/${drinks.id}`,
      owner.cookie,
      { name: "Refrescos" },
    );
    assert.equal(renamed.status, 200);
    assert.deepEqual(
      (await search("q=fresa")).items.map((item) => item.name),
      ["Galleta de fresa"],
    );
    assert.deepEqual(
      (await search("q=refrescos")).items.map((item) => item.name),
      ["Café helado"],
    );
  });
  it("searches every store's products, and suggests the first matches", async () => {
    const categoryName = `Búsqueda ${stamp}`;
    const category = await data<Category>(await createCategory(categoryName));
    const shown = randomUUID();
    const name = `Guayaba ${stamp}`;
    await db.insert(products).values([
      {
        id: shown,
        storeId,
        name,
        price: 40,
        currency: "NIO",
        status: "ACTIVE",
        categoryId: category.id,
      },
      {
        id: randomUUID(),
        storeId,
        name: `Guayaba borrador ${stamp}`,
        status: "DRAFT",
        categoryId: category.id,
      },
    ]);

    type Result = {
      items: { id: string; name: string; storeName: string }[];
      total: number;
      facets: {
        total: number;
        categories: Record<string, number>;
        price: { min: number; max: number } | null;
      };
    };
    const page = await data<Result>(
      await app.request(
        `/api/catalog/products?q=${encodeURIComponent(stamp)}&sort=name`,
      ),
    );
    assert.deepEqual(
      page.items.map((item) => item.name),
      [name],
      "drafts stay out of the marketplace search",
    );
    assert.equal(page.items[0]?.storeName.length > 0, true);
    assert.equal(page.facets.categories[categoryName], 1);
    assert.deepEqual(page.facets.price, { min: 40, max: 40 });

    const byPrice = await data<Result>(
      await app.request(
        `/api/catalog/products?q=${encodeURIComponent(stamp)}&priceMin=500`,
      ),
    );
    assert.equal(byPrice.total, 0);
    assert.deepEqual(
      byPrice.facets.price,
      { min: 40, max: 40 },
      "price bounds ignore the slider",
    );
    assert.equal(
      (
        await app.request(
          `/api/catalog/products?q=${encodeURIComponent(stamp)}&priceMin=cheap`,
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await app.request(
          `/api/catalog/products?q=${encodeURIComponent(stamp)}&priceMin=80&priceMax=10`,
        )
      ).status,
      400,
    );

    const filtered = await data<Result>(
      await app.request(
        `/api/catalog/products?q=${encodeURIComponent(stamp)}&category=${encodeURIComponent(categoryName)}`,
      ),
    );
    assert.deepEqual(
      filtered.items.map((item) => item.id),
      [shown],
    );
    assert.equal(filtered.facets.total, 1);

    const suggested = await data<{ items: { id: string }[] }>(
      await app.request(
        `/api/catalog/products/suggest?q=${encodeURIComponent(name)}`,
      ),
    );
    assert.equal(suggested.items.length <= 10, true);
    assert.equal(
      suggested.items.some((item) => item.id === shown),
      true,
    );
    assert.equal(
      (await app.request("/api/catalog/products/suggest")).status,
      400,
    );
  });
  it("matches Spanish plurals, prefixes, accents and swapped letters", async () => {
    const clothes = await data<Category>(await createCategory("Ropa"));
    const shirt = randomUUID();
    await db.insert(products).values([
      {
        id: shirt,
        storeId,
        name: "Camisa de algodón",
        price: 300,
        currency: "NIO",
        status: "ACTIVE",
        categoryId: clothes.id,
      },
      {
        id: randomUUID(),
        storeId,
        name: "Pantalón vaquero",
        price: 600,
        currency: "NIO",
        status: "ACTIVE",
        categoryId: clothes.id,
      },
      {
        id: randomUUID(),
        storeId,
        name: "Zapatos de cuero",
        price: 900,
        currency: "NIO",
        status: "ACTIVE",
        categoryId: clothes.id,
      },
      {
        id: randomUUID(),
        storeId,
        name: "Bolso tejido",
        description: "Combina con cualquier camisa.",
        price: 400,
        currency: "NIO",
        status: "ACTIVE",
        categoryId: clothes.id,
      },
    ]);
    const names = async (q: string) =>
      (
        await data<{ items: { name: string }[] }>(
          await app.request(
            `/api/stores/${storeId}/catalog/products?categoryId=${clothes.id}&q=${encodeURIComponent(q)}`,
          ),
        )
      ).items.map((item) => item.name);

    assert.deepEqual(
      await names("camisas"),
      ["Camisa de algodón", "Bolso tejido"],
      "a plural finds the singular, a name match ranks first",
    );
    assert.deepEqual(await names("CAMI"), [
      "Camisa de algodón",
      "Bolso tejido",
    ]);
    assert.deepEqual(await names("zapato"), ["Zapatos de cuero"]);
    assert.deepEqual(await names("pantalon"), ["Pantalón vaquero"]);
    assert.deepEqual(await names("panatlon"), ["Pantalón vaquero"]);
    assert.deepEqual(
      await names("camisa de algodon"),
      ["Camisa de algodón"],
      "every word must match",
    );
    assert.deepEqual(await names("¿¡!?"), [
      "Bolso tejido",
      "Camisa de algodón",
      "Pantalón vaquero",
      "Zapatos de cuero",
    ]);

    // A renamed store is searchable under its new name right away.
    const [store] = await db
      .select({ name: stores.name })
      .from(stores)
      .where(eq(stores.id, storeId));
    await db
      .update(stores)
      .set({ name: `Renombrada ${stamp}` })
      .where(eq(stores.id, storeId));
    const found = await data<{ items: { id: string; storeName: string }[] }>(
      await app.request(
        `/api/catalog/products?q=${encodeURIComponent(`renombrada ${stamp} algodon`)}`,
      ),
    );
    assert.deepEqual(
      found.items.map((item) => [item.id, item.storeName]),
      [[shirt, `Renombrada ${stamp}`]],
    );
    await db
      .update(stores)
      .set({ name: store?.name ?? "" })
      .where(eq(stores.id, storeId));
  });
  it("shows an active product's public page, and hides drafts", async () => {
    const shelf = await data<Category>(await createCategory("Estante"));
    const shown = randomUUID();
    const draft = randomUUID();
    await db.insert(products).values([
      {
        id: shown,
        storeId,
        name: "Té verde",
        description: "Hojas sueltas, 100 g.",
        price: 120,
        currency: "NIO",
        status: "ACTIVE",
        categoryId: shelf.id,
        imageUrl: "https://example.test/products/te.webp",
      },
      { id: draft, storeId, name: "Té en borrador", status: "DRAFT" },
    ]);

    // No cookie: the page is public.
    const response = await app.request(`/api/catalog/products/${shown}`);
    assert.equal(response.status, 200);
    const product = await data<{
      name: string;
      description: string | null;
      price: number | null;
      images: string[];
      category: { id: string; name: string } | null;
      store: Record<string, unknown>;
    }>(response);
    assert.equal(product.name, "Té verde");
    assert.equal(product.description, "Hojas sueltas, 100 g.");
    assert.equal(product.price, 120);
    assert.deepEqual(product.images, ["https://example.test/products/te.webp"]);
    assert.deepEqual(product.category, { id: shelf.id, name: "Estante" });
    assert.deepEqual(Object.keys(product.store).sort(), [
      "avgRating",
      "description",
      "email",
      "id",
      "logoUrl",
      "name",
      "phone",
      "reviewCount",
      "slug",
      "whatsapp",
    ]);

    for (const id of [draft, randomUUID()]) {
      assert.equal(
        (await app.request(`/api/catalog/products/${id}`)).status,
        404,
      );
    }
    assert.equal(
      (await app.request("/api/catalog/products/not-an-id")).status,
      400,
    );
  });
  it("puts new categories last and reorders them all at once", async () => {
    const list = async (id = storeId, cookie = owner.cookie) =>
      data<Category[]>(
        await send("GET", `/api/stores/${id}/product-categories`, cookie),
      );
    await createCategory("Zeta orden");
    const names = (await list()).map((category) => category.name);
    assert.equal(names.at(-1), "Zeta orden");

    const reversed = (await list()).map((category) => category.id).reverse();
    const reordered = await send(
      "PUT",
      `/api/stores/${storeId}/product-categories/order`,
      owner.cookie,
      { ids: reversed },
    );
    assert.equal(reordered.status, 200);
    assert.deepEqual(
      (await data<Category[]>(reordered)).map((category) => category.id),
      reversed,
    );
    assert.deepEqual(
      (await list()).map((category) => category.id),
      reversed,
    );

    // A list that misses a category, or names one twice, is refused.
    for (const ids of [
      reversed.slice(1),
      [...reversed.slice(1), reversed[1]],
    ]) {
      const stale = await send(
        "PUT",
        `/api/stores/${storeId}/product-categories/order`,
        owner.cookie,
        { ids },
      );
      assert.equal(stale.status, 409);
    }
    // Someone else's store answers forbidden.
    assert.equal(
      (
        await send(
          "PUT",
          `/api/stores/${storeId}/product-categories/order`,
          other.cookie,
          { ids: reversed },
        )
      ).status,
      403,
    );
  });
});
