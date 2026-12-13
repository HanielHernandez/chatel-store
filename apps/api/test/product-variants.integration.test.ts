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
const { categories, products, productVariants, stores } = await import(
  "../src/db/schema/catalog.ts"
);
const { orderItems, orders } = await import("../src/db/schema/orders.ts");
const { productSearch } = await import("../src/db/schema/search.ts");

const origin = "http://localhost:3001";
const password = "test-password-1";

const ready = await pool
  .query('select id from "product_variant" limit 1')
  .then(() => true)
  .catch(() => false);

type Variant = {
  id: string;
  name: string;
  price: number | null;
  stock: number | null;
};

type ProductDetail = {
  id: string;
  stock: number | null;
  variants: Variant[];
};

type PublicProduct = {
  soldOut: boolean;
  variants: { id: string; name: string; price: number; soldOut: boolean }[];
};

describe("product variants", {
  skip: ready ? false : "product_variant is not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const categoryId = randomUUID();
  const storeId = randomUUID();
  const plainId = randomUUID();
  const userIds: string[] = [];
  let ownerCookie = "";
  let customerCookie = "";
  let keyCount = 0;
  let productId = "";

  async function signIn(email: string) {
    const response = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
    });
    return response.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
  }

  before(async () => {
    const ownerEmail = `own-var-${stamp}@chatel.test`;
    const owner = await auth.api.createUser({
      body: {
        email: ownerEmail,
        password,
        name: "Owner",
        role: ROLES.BUSINESS_OWNER,
      },
    });
    const customerEmail = `cust-var-${stamp}@chatel.test`;
    const customer = await auth.api.createUser({
      body: {
        email: customerEmail,
        password,
        name: "Ana Cliente",
        role: ROLES.CUSTOMER,
      },
    });
    userIds.push(owner.user.id, customer.user.id);
    ownerCookie = await signIn(ownerEmail);
    customerCookie = await signIn(customerEmail);
    await db
      .insert(categories)
      .values({ id: categoryId, name: `Variantes ${stamp}` });
    await db.insert(stores).values({
      id: storeId,
      name: `Variantes ${stamp}`,
      slug: `variantes-${stamp}`,
      email: `variantes-${stamp}@chatel.test`,
      categoryId,
      ownerUserId: owner.user.id,
      status: "ACTIVE",
    });
    await db.insert(products).values({
      id: plainId,
      storeId,
      name: "Pan",
      price: 20,
      currency: "NIO",
      stock: 3,
      status: "ACTIVE",
    });
  });

  after(async () => {
    await db.delete(orders).where(eq(orders.storeId, storeId));
    await db.delete(products).where(eq(products.storeId, storeId));
    await db.delete(stores).where(eq(stores.id, storeId));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.delete(user).where(inArray(user.id, userIds));
  });

  function send(method: string, path: string, body: object, cookie: string) {
    return app.request(path, {
      method,
      headers: { "content-type": "application/json", origin, cookie },
      body: JSON.stringify(body),
    });
  }

  function place(
    items: { productId: string; variantId?: string; quantity: number }[],
  ) {
    keyCount += 1;
    return app.request("/api/orders", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin,
        cookie: customerCookie,
        "idempotency-key": `key-var-${stamp}-${keyCount}`,
      },
      body: JSON.stringify({
        storeId,
        items,
        fulfillment: "pickup",
        contactPhone: "8888 8888",
      }),
    });
  }

  async function publicProduct(): Promise<PublicProduct> {
    const response = await app.request(`/api/catalog/products/${productId}`);
    assert.equal(response.status, 200);
    return ((await response.json()) as { data: PublicProduct }).data;
  }

  async function searchSoldOut(): Promise<boolean | undefined> {
    const [row] = await db
      .select({ soldOut: productSearch.soldOut })
      .from(productSearch)
      .where(eq(productSearch.productId, productId));
    return row?.soldOut;
  }

  async function variantStocks(): Promise<(number | null)[]> {
    const rows = await db
      .select({ stock: productVariants.stock })
      .from(productVariants)
      .where(eq(productVariants.productId, productId))
      .orderBy(productVariants.position);
    return rows.map((row) => row.stock);
  }

  it("creates a product with variants and ignores its own stock", async () => {
    const response = await send(
      "POST",
      `/api/stores/${storeId}/products`,
      {
        name: "Camiseta",
        price: 300,
        stock: 10,
        status: "ACTIVE",
        variants: [
          { name: "Talla S", stock: 2 },
          { name: "Talla M", price: 350, stock: 1 },
          { name: "Talla L" },
        ],
      },
      ownerCookie,
    );
    assert.equal(response.status, 201);
    const { data } = (await response.json()) as { data: ProductDetail };
    productId = data.id;
    assert.equal(data.stock, null);
    assert.deepEqual(
      data.variants.map(({ name, price, stock }) => ({ name, price, stock })),
      [
        { name: "Talla S", price: null, stock: 2 },
        { name: "Talla M", price: 350, stock: 1 },
        { name: "Talla L", price: null, stock: null },
      ],
    );

    const page = await publicProduct();
    assert.equal(page.soldOut, false);
    assert.deepEqual(
      page.variants.map(({ name, price, soldOut }) => ({
        name,
        price,
        soldOut,
      })),
      [
        { name: "Talla S", price: 300, soldOut: false },
        { name: "Talla M", price: 350, soldOut: false },
        { name: "Talla L", price: 300, soldOut: false },
      ],
    );
    assert.equal(await searchSoldOut(), false);
  });

  it("refuses repeated variant names, ignoring case", async () => {
    const response = await send(
      "PATCH",
      `/api/products/${productId}`,
      { variants: [{ name: "Rojo" }, { name: "rojo" }] },
      ownerCookie,
    );
    assert.equal(response.status, 400);
  });

  it("finds products by variant name", async () => {
    const response = await app.request(
      `/api/stores/${storeId}/catalog/products?q=${encodeURIComponent("Talla M")}`,
    );
    const { data } = (await response.json()) as {
      data: { items: { id: string }[] };
    };
    assert.ok(data.items.some((item) => item.id === productId));
  });

  it("needs a variant, prices the line by it and takes its stock", async () => {
    const page = await publicProduct();
    const [small, medium] = page.variants;
    assert.ok(small && medium);

    const unchosen = await place([{ productId, quantity: 1 }]);
    assert.equal(unchosen.status, 409);
    const unchosenBody = (await unchosen.json()) as { error: { code: string } };
    assert.equal(unchosenBody.error.code, "VARIANT_REQUIRED");

    const tooMany = await place([
      { productId, variantId: medium.id, quantity: 2 },
    ]);
    assert.equal(tooMany.status, 409);
    const tooManyBody = (await tooMany.json()) as {
      error: {
        code: string;
        details: { items: { variantId: string; available: number }[] };
      };
    };
    assert.equal(tooManyBody.error.code, "OUT_OF_STOCK");
    assert.deepEqual(tooManyBody.error.details.items[0], {
      productId,
      variantId: medium.id,
      available: 1,
    });

    const wrong = await place([
      { productId: plainId, variantId: medium.id, quantity: 1 },
    ]);
    assert.equal(wrong.status, 409);

    const placed = await place([
      { productId, variantId: small.id, quantity: 2 },
      { productId, variantId: medium.id, quantity: 1 },
      { productId: plainId, quantity: 1 },
    ]);
    assert.equal(placed.status, 201);
    const { data: order } = (await placed.json()) as {
      data: {
        id: string;
        subtotal: number;
        items: {
          name: string;
          variantName: string | null;
          unitPrice: number;
        }[];
      };
    };
    assert.equal(order.subtotal, 300 * 2 + 350 + 20);
    assert.deepEqual(
      order.items.map(({ name, variantName, unitPrice }) => ({
        name,
        variantName,
        unitPrice,
      })),
      [
        { name: "Camiseta (Talla S)", variantName: "Talla S", unitPrice: 300 },
        { name: "Camiseta (Talla M)", variantName: "Talla M", unitPrice: 350 },
        { name: "Pan", variantName: null, unitPrice: 20 },
      ],
    );
    assert.deepEqual(await variantStocks(), [0, 0, null]);
    const [plain] = await db
      .select({ stock: products.stock })
      .from(products)
      .where(eq(products.id, plainId));
    assert.equal(plain?.stock, 2);

    // S and M are out; L does not track stock, so the product is not.
    const after = await publicProduct();
    assert.deepEqual(
      after.variants.map((variant) => variant.soldOut),
      [true, true, false],
    );
    assert.equal(after.soldOut, false);
    assert.equal(await searchSoldOut(), false);

    // Cancelling gives the units back to each variant.
    const cancelled = await send(
      "PATCH",
      `/api/orders/${order.id}/status`,
      { status: "cancelled" },
      customerCookie,
    );
    assert.equal(cancelled.status, 200);
    assert.deepEqual(await variantStocks(), [2, 1, null]);
  });

  it("keeps variant ids on edit and is sold out when every variant is", async () => {
    const current = await app.request(`/api/products/${productId}`, {
      headers: { origin, cookie: ownerCookie },
    });
    const { data } = (await current.json()) as { data: ProductDetail };
    const [small, medium] = data.variants;
    assert.ok(small && medium);

    // L is removed, M renamed; both remaining track stock and have none.
    const response = await send(
      "PATCH",
      `/api/products/${productId}`,
      {
        variants: [
          { id: medium.id, name: "Talla M (azul)", stock: 0 },
          { id: small.id, name: small.name, stock: 0 },
        ],
      },
      ownerCookie,
    );
    assert.equal(response.status, 200);
    const { data: saved } = (await response.json()) as { data: ProductDetail };
    assert.deepEqual(
      saved.variants.map((variant) => [variant.id, variant.name]),
      [
        [medium.id, "Talla M (azul)"],
        [small.id, "Talla S"],
      ],
    );
    assert.equal((await publicProduct()).soldOut, true);
    assert.equal(await searchSoldOut(), true);

    // Past order lines keep the copied names after a variant is removed.
    const [line] = await db
      .select({ name: orderItems.name })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(eq(orders.storeId, storeId))
      .limit(1);
    assert.ok(line?.name.startsWith("Camiseta ("));

    // Another product's variant id is refused.
    const foreign = await send(
      "PATCH",
      `/api/products/${plainId}`,
      { variants: [{ id: small.id, name: "Robada" }] },
      ownerCookie,
    );
    assert.equal(foreign.status, 400);
  });

  it("removing every variant brings back the product's own stock", async () => {
    const response = await send(
      "PATCH",
      `/api/products/${productId}`,
      { variants: [], stock: 4 },
      ownerCookie,
    );
    assert.equal(response.status, 200);
    const { data } = (await response.json()) as { data: ProductDetail };
    assert.equal(data.stock, 4);
    assert.deepEqual(data.variants, []);
    const page = await publicProduct();
    assert.equal(page.soldOut, false);
    assert.deepEqual(page.variants, []);
    assert.equal(await searchSoldOut(), false);
  });
});
