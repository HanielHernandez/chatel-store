import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ownerStoreSchema,
  updateStoreSchema,
} from "../src/modules/stores/schemas.ts";

const categoryId = "11111111-1111-4111-8111-111111111111";

describe("store coordinates", () => {
  it("accepts a map point, an empty point, and rejects a latitude past 90", () => {
    const valid = ownerStoreSchema.safeParse({
      name: "Café",
      description: "Café de especialidad",
      categoryId,
      latitude: 12.8654,
      longitude: -85.2072,
    });
    assert.equal(valid.success, true);

    const empty = ownerStoreSchema.safeParse({
      name: "Café",
      description: "Café de especialidad",
      categoryId,
      latitude: null,
      longitude: null,
    });
    assert.equal(empty.success, true);

    const high = ownerStoreSchema.safeParse({
      name: "Café",
      description: "Café de especialidad",
      categoryId,
      latitude: 90.1,
      longitude: -85.2072,
    });
    assert.equal(high.success, false);

    const half = ownerStoreSchema.safeParse({
      name: "Café",
      description: "Café de especialidad",
      categoryId,
      latitude: 12.8654,
    });
    assert.equal(half.success, false);
  });

  it("leaves coordinates out of an unrelated update and rejects a longitude past 180", () => {
    const parsed = updateStoreSchema.safeParse({ name: "Nuevo nombre" });
    assert.equal(parsed.success, true);
    if (!parsed.success) {
      return;
    }
    assert.equal("latitude" in parsed.data, false);
    assert.equal("longitude" in parsed.data, false);

    const cleared = updateStoreSchema.safeParse({
      latitude: null,
      longitude: null,
    });
    assert.equal(cleared.success, true);

    const invalid = updateStoreSchema.safeParse({
      latitude: 12.8654,
      longitude: 200,
    });
    assert.equal(invalid.success, false);
  });
});
