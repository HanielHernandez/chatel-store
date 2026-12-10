import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildItems } from "../src/modules/imports/process.ts";

function build(
  data: Record<string, unknown>,
  issues: { field: "currency"; message: string }[] = [],
  storeCurrency: "NIO" | "USD" = "NIO",
) {
  const [item] = buildItems(
    "job",
    [{ data, sourceRow: null, issues }],
    [],
    [],
    storeCurrency,
  );
  assert.ok(item);
  return item;
}

describe("import default currency", () => {
  it("uses NIO when the file states no currency", () => {
    for (const currency of [undefined, null, "", "  "]) {
      const item = build({ name: "Café", price: 180, currency });
      assert.equal(item.data.currency, "NIO", String(currency));
      assert.equal(item.valid, true, String(currency));
    }
  });

  it("uses the store's currency, whichever it is", () => {
    const item = build({ name: "Café", price: 5 }, [], "USD");
    assert.equal(item.data.currency, "USD");
    assert.equal(item.valid, true);
  });

  it("keeps a currency the file states, and flags one that is not the store's", () => {
    const same = build({ name: "Café", price: 5, currency: "USD" }, [], "USD");
    assert.equal(same.data.currency, "USD");
    assert.equal(same.valid, true);

    const other = build({ name: "Café", price: 5, currency: "USD" });
    assert.equal(other.data.currency, "USD", "never converted");
    assert.equal(other.valid, false);
    assert.deepEqual(other.errors, [
      { path: "currency", message: "Esta tienda vende en córdobas (C$)." },
    ]);
  });

  it("does not replace a currency the file names but we reject", () => {
    const item = build({ name: "Café", price: 5, currency: null }, [
      { field: "currency", message: "La moneda EUR no se admite." },
    ]);
    assert.equal(item.data.currency, null);
    assert.equal(item.valid, false);
  });
});
