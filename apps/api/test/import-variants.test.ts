import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  groupCandidates,
  nameOutsideGroup,
  namesForManualGroup,
  splitMeasureSuffix,
  variantErrors,
} from "../src/modules/imports/grouping.ts";
import { buildItems, imageCandidates } from "../src/modules/imports/process.ts";

function keys() {
  let next = 0;
  return () => `g${++next}`;
}

function candidate(data: Record<string, unknown>) {
  return { data, sourceRow: null, issues: [] };
}

describe("splitMeasureSuffix", () => {
  it("splits a trailing size, weight or volume", () => {
    assert.deepEqual(splitMeasureSuffix("Café Las Flores 250 g"), {
      base: "Café Las Flores",
      variant: "250 g",
    });
    assert.deepEqual(splitMeasureSuffix("Café Las Flores 1kg"), {
      base: "Café Las Flores",
      variant: "1kg",
    });
    assert.deepEqual(splitMeasureSuffix("Aceite Clover (1.5 L)"), {
      base: "Aceite Clover",
      variant: "1.5 L",
    });
    assert.deepEqual(splitMeasureSuffix("Jugo de naranja - 500 ml"), {
      base: "Jugo de naranja",
      variant: "500 ml",
    });
    assert.deepEqual(splitMeasureSuffix("Leche 1 litro"), {
      base: "Leche",
      variant: "1 litro",
    });
  });

  it("leaves names without a trailing quantity alone", () => {
    assert.equal(splitMeasureSuffix("Café Las Flores"), null);
    assert.equal(splitMeasureSuffix("Coca-Cola"), null);
    assert.equal(splitMeasureSuffix("Pack 12 latas"), null);
    assert.equal(splitMeasureSuffix("500 g"), null, "nothing before it");
    assert.equal(
      splitMeasureSuffix("Café 1945"),
      null,
      "a number is not a size",
    );
  });
});

describe("groupCandidates", () => {
  it("groups the same coffee in 250 g, 500 g and 1 kg", () => {
    const result = groupCandidates(
      [
        candidate({
          name: "Café Las Flores 250 g",
          price: 120,
          currency: "NIO",
        }),
        candidate({
          name: "Café Las Flores 500 g",
          price: 220,
          currency: "NIO",
        }),
        candidate({
          name: "Café Las Flores 1 kg",
          price: 400,
          currency: "NIO",
        }),
      ],
      keys(),
    );
    assert.deepEqual(
      result.map((item) => [item.groupKey, item.data.name, item.variantName]),
      [
        ["g1", "Café Las Flores", "250 g"],
        ["g1", "Café Las Flores", "500 g"],
        ["g1", "Café Las Flores", "1 kg"],
      ],
    );
    assert.deepEqual(
      result.map((item) => item.data.price),
      [120, 220, 400],
      "each keeps its price",
    );
  });

  it("keeps different coffees apart, even in the same sizes", () => {
    const result = groupCandidates(
      [
        candidate({ name: "Café Las Flores 250 g", price: 120 }),
        candidate({ name: "Café Presto 250 g", price: 110 }),
        candidate({ name: "Café Las Flores Oscuro 500 g", price: 230 }),
        candidate({ name: "Café Las Flores 500 g", price: 220 }),
      ],
      keys(),
    );
    assert.deepEqual(
      result.map((item) => [item.groupKey, item.data.name]),
      [
        ["g1", "Café Las Flores"],
        [null, "Café Presto 250 g"],
        [null, "Café Las Flores Oscuro 500 g"],
        ["g1", "Café Las Flores"],
      ],
    );
  });

  it("does not group when in doubt", () => {
    const cases = [
      // Different product codes: the store tracks them as separate products.
      [
        { name: "Café 250 g", sku: "C-250", price: 1 },
        { name: "Café 500 g", sku: "C-500", price: 2 },
      ],
      // Different categories.
      [
        { name: "Jabón 100 g", category: "Higiene", price: 1 },
        { name: "Jabón 200 g", category: "Lavandería", price: 2 },
      ],
      // Different currencies.
      [
        { name: "Café 250 g", currency: "NIO", price: 1 },
        { name: "Café 500 g", currency: "USD", price: 2 },
      ],
      // The same size twice.
      [
        { name: "Café 250 g", price: 1 },
        { name: "Café 250g", price: 2 },
      ],
      // Only one.
      [{ name: "Café 250 g", price: 1 }],
    ];
    for (const rows of cases) {
      const result = groupCandidates(rows.map(candidate), keys());
      assert.ok(
        result.every((item) => item.groupKey === null),
        JSON.stringify(rows),
      );
      assert.deepEqual(
        result.map((item) => item.data.name),
        rows.map((row) => row.name),
        "names untouched",
      );
    }
  });

  it("groups rows of a sheet's variant column with the same name", () => {
    const result = groupCandidates(
      [
        {
          ...candidate({ name: "Camiseta Chatel", price: 300 }),
          variantCell: "S",
        },
        {
          ...candidate({ name: "camiseta chatel", price: 300 }),
          variantCell: "M",
        },
        { ...candidate({ name: "Gorra", price: 150 }), variantCell: "Única" },
      ],
      keys(),
    );
    assert.deepEqual(
      result.map((item) => [item.groupKey, item.data.name, item.variantName]),
      [
        ["g1", "Camiseta Chatel", "S"],
        ["g1", "Camiseta Chatel", "M"],
        [null, "Gorra", null],
      ],
    );
  });

  it("keeps the image model's groups that pass, and undoes the rest", () => {
    const result = groupCandidates(
      [
        {
          ...candidate({ name: "Helado", price: 50, category: "Postres" }),
          groupKey: "image-0",
          variantName: "Fresa",
        },
        {
          ...candidate({ name: "Helado", price: 50 }),
          groupKey: "image-0",
          variantName: "Vainilla",
        },
        {
          ...candidate({ name: "Pan", price: 20 }),
          groupKey: "image-1",
          variantName: "Blanco",
        },
        {
          ...candidate({ name: "Pan", price: 25 }),
          groupKey: "image-1",
          variantName: "blanco",
        },
      ],
      keys(),
    );
    assert.deepEqual(
      result.map((item) => [
        item.groupKey,
        item.data.name,
        item.variantName,
        item.data.category,
      ]),
      [
        ["g1", "Helado", "Fresa", "Postres"],
        ["g1", "Helado", "Vainilla", "Postres"],
        [null, "Pan Blanco", null, undefined],
        [null, "Pan blanco", null, undefined],
      ],
    );
  });
});

describe("imageCandidates", () => {
  it("makes one candidate per variant, with the product's fields", () => {
    const candidates = imageCandidates(
      {
        name: "Café Las Flores",
        category: "Café",
        currency: "NIO",
        variants: [
          { name: "250 g", price: 120 },
          { name: "500 g", price: 220 },
        ],
      },
      3,
    );
    assert.deepEqual(candidates, [
      {
        data: {
          name: "Café Las Flores",
          category: "Café",
          currency: "NIO",
          price: 120,
        },
        sourceRow: null,
        issues: [],
        groupKey: "image-3",
        variantName: "250 g",
      },
      {
        data: {
          name: "Café Las Flores",
          category: "Café",
          currency: "NIO",
          price: 220,
        },
        sourceRow: null,
        issues: [],
        groupKey: "image-3",
        variantName: "500 g",
      },
    ]);
  });

  it("puts a single variant back into the name", () => {
    assert.deepEqual(
      imageCandidates(
        { name: "Café", price: 100, variants: [{ name: "1 kg", price: 380 }] },
        0,
      ),
      [
        {
          data: { name: "Café 1 kg", price: 380 },
          sourceRow: null,
          issues: [],
        },
      ],
    );
  });
});

describe("buildItems with variants", () => {
  it("matches a group once and shares the match", () => {
    const items = buildItems(
      "job",
      [
        candidate({ name: "Café Las Flores 250 g", price: 120 }),
        candidate({ name: "Café Las Flores 500 g", price: 220 }),
        candidate({ name: "Té verde", price: 80 }),
      ],
      [{ id: "p1", name: "café las flores", sku: null }],
    );
    assert.deepEqual(
      items.map((item) => [
        item.action,
        item.matchedProductId,
        item.variantName,
        item.valid,
      ]),
      [
        ["update", "p1", "250 g", true],
        ["update", "p1", "500 g", true],
        ["create", null, null, true],
      ],
    );
    assert.equal(items[0]?.groupId, items[1]?.groupId);
    assert.notEqual(items[0]?.groupId, null);
  });

  it("does not flag a group's shared code as repeated", () => {
    const items = buildItems(
      "job",
      [
        {
          ...candidate({ name: "Café", sku: "CAF", price: 120 }),
          groupKey: "image-0",
          variantName: "250 g",
        },
        {
          ...candidate({ name: "Café", sku: "CAF", price: 220 }),
          groupKey: "image-0",
          variantName: "500 g",
        },
      ],
      [],
    );
    assert.deepEqual(
      items.map((item) => [item.valid, item.errors]),
      [
        [true, null],
        [true, null],
      ],
    );
  });
});

describe("variantErrors", () => {
  it("flags a missing or repeated variant name", () => {
    const errors = variantErrors([
      {
        id: "a",
        groupId: "g",
        variantName: "250 g",
        position: 0,
        action: "create",
      },
      {
        id: "b",
        groupId: "g",
        variantName: "250 G",
        position: 1,
        action: "create",
      },
      {
        id: "c",
        groupId: "g",
        variantName: " ",
        position: 2,
        action: "create",
      },
      {
        id: "d",
        groupId: null,
        variantName: null,
        position: 3,
        action: "create",
      },
    ]);
    assert.deepEqual([...errors.keys()], ["b", "c"]);
    assert.equal(
      errors.get("b")?.[0]?.message,
      "Otra variante de este producto ya tiene este nombre.",
    );
    assert.equal(
      errors.get("c")?.[0]?.message,
      "Falta el nombre de la variante.",
    );
  });
});

describe("manual grouping names", () => {
  it("finds the shared name and the variants", () => {
    assert.deepEqual(
      namesForManualGroup([
        { name: "Café Las Flores 250 g", variantName: null },
        { name: "Café Las Flores 1 kg", variantName: null },
      ]),
      { name: "Café Las Flores", variants: ["250 g", "1 kg"] },
    );
    assert.deepEqual(
      namesForManualGroup([
        { name: "Helado de fresa", variantName: null },
        { name: "Helado de vainilla", variantName: null },
      ]),
      { name: "Helado de", variants: ["fresa", "vainilla"] },
    );
    assert.deepEqual(
      namesForManualGroup(
        [
          { name: "Helado de fresa", variantName: null },
          { name: "Helado", variantName: "Chocolate" },
          { name: "Sorbete de mango", variantName: null },
        ],
        "Helado",
      ),
      {
        name: "Helado",
        variants: ["de fresa", "Chocolate", "Sorbete de mango"],
      },
    );
    assert.deepEqual(
      namesForManualGroup([
        { name: "Café", variantName: null },
        { name: "Café 500 g", variantName: null },
      ]),
      { name: "Café", variants: [null, "500 g"] },
      "nothing left to name the first",
    );
  });

  it("puts the variant back in the name when separating", () => {
    assert.equal(
      nameOutsideGroup("Café Las Flores", "500 g"),
      "Café Las Flores 500 g",
    );
    assert.equal(nameOutsideGroup("Café 500 g", "500 g"), "Café 500 g");
    assert.equal(nameOutsideGroup("Café", null), "Café");
  });
});
