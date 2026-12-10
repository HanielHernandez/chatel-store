import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkImportItem } from "../src/modules/imports/validation.ts";
import { ProductImportSchema } from "../src/modules/products/schemas.ts";

const complete = {
  name: "Café molido 500 g",
  price: 180,
  currency: "NIO",
};

describe("ProductImportSchema", () => {
  it("accepts a complete product and fills optional fields with null", () => {
    assert.deepEqual(ProductImportSchema.parse(complete), {
      ...complete,
      description: null,
      sku: null,
      stock: null,
      category: null,
    });
  });

  it("trims a category name and rejects an empty or overlong one", () => {
    assert.equal(
      ProductImportSchema.parse({ ...complete, category: "  Bebidas " })
        .category,
      "Bebidas",
    );
    for (const category of ["", "   ", "x".repeat(101), 3]) {
      assert.equal(
        ProductImportSchema.safeParse({ ...complete, category }).success,
        false,
        JSON.stringify(category),
      );
    }
  });

  it("accepts stock as a whole, nonnegative number", () => {
    assert.equal(
      ProductImportSchema.parse({ ...complete, stock: 12 }).stock,
      12,
    );
    assert.equal(ProductImportSchema.parse({ ...complete, stock: 0 }).stock, 0);
    for (const stock of [-1, 1.5, "12"]) {
      assert.equal(
        ProductImportSchema.safeParse({ ...complete, stock }).success,
        false,
        String(stock),
      );
    }
  });

  it("trims text and keeps a description and SKU", () => {
    const parsed = ProductImportSchema.parse({
      ...complete,
      name: "  Café  ",
      description: " Tostado medio ",
      sku: " CAF-500 ",
    });
    assert.equal(parsed.name, "Café");
    assert.equal(parsed.description, "Tostado medio");
    assert.equal(parsed.sku, "CAF-500");
  });

  it("accepts a price of zero and two decimals", () => {
    assert.equal(
      ProductImportSchema.safeParse({ ...complete, price: 0 }).success,
      true,
    );
    assert.equal(
      ProductImportSchema.safeParse({ ...complete, price: 12.35 }).success,
      true,
    );
  });

  it("rejects a negative price, more than two decimals, and a text price", () => {
    for (const price of [
      -1,
      12.345,
      "180",
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ]) {
      assert.equal(
        ProductImportSchema.safeParse({ ...complete, price }).success,
        false,
        `price ${String(price)} should be rejected`,
      );
    }
  });

  it("rejects a price too large for the product table", () => {
    assert.equal(
      ProductImportSchema.safeParse({ ...complete, price: 10_000_000_000 })
        .success,
      false,
    );
  });

  it("never fills in a missing price or currency", () => {
    const { price: _price, ...withoutPrice } = complete;
    const { currency: _currency, ...withoutCurrency } = complete;
    assert.equal(ProductImportSchema.safeParse(withoutPrice).success, false);
    assert.equal(ProductImportSchema.safeParse(withoutCurrency).success, false);
  });

  it("accepts only NIO and USD", () => {
    assert.equal(
      ProductImportSchema.safeParse({ ...complete, currency: "USD" }).success,
      true,
    );
    for (const currency of ["MXN", "nio", "C$", ""]) {
      assert.equal(
        ProductImportSchema.safeParse({ ...complete, currency }).success,
        false,
      );
    }
  });

  it("rejects an empty or blank name", () => {
    assert.equal(
      ProductImportSchema.safeParse({ ...complete, name: "" }).success,
      false,
    );
    assert.equal(
      ProductImportSchema.safeParse({ ...complete, name: "   " }).success,
      false,
    );
  });
});

describe("checkImportItem", () => {
  it("marks a complete item valid with no errors", () => {
    const checked = checkImportItem(complete, "NIO");
    assert.equal(checked.valid, true);
    assert.equal(checked.errors, null);
    assert.equal(checked.product?.name, "Café molido 500 g");
  });

  it("lists every problem with the field it belongs to", () => {
    const checked = checkImportItem({ name: "", price: -5 }, "NIO");
    assert.equal(checked.valid, false);
    assert.equal(checked.product, null);
    const paths = checked.errors?.map((error) => error.path).sort();
    assert.deepEqual(paths, ["currency", "name", "price"]);
  });

  it("refuses a price in another currency than the store's", () => {
    const checked = checkImportItem(complete, "USD");
    assert.equal(checked.valid, false);
    assert.deepEqual(checked.errors, [
      { path: "currency", message: "Esta tienda vende en dólares (US$)." },
    ]);
  });
});
