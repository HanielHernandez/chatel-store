import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/messages/messages";
import { maxProductCategories } from "../src/db/schema/catalog.ts";
import {
  type CategorizationClient,
  categorizationBatchSize,
  categorizeProducts,
} from "../src/lib/ai/categorize-products.ts";
import { withPerceivedCategories } from "../src/modules/imports/process.ts";

const env = { ANTHROPIC_API_KEY: "test-key" };

/** A fake client answering each request with `answer(products)`. */
function fakeClient(
  answer: (products: { index: number; name: string }[]) => unknown,
  calls: MessageCreateParamsNonStreaming[] = [],
): CategorizationClient {
  return {
    messages: {
      async create(params) {
        calls.push(params);
        const content = String(params.messages[0]?.content);
        const products = JSON.parse(content.split("Products:\n")[1] ?? "[]");
        return {
          id: "msg",
          type: "message",
          role: "assistant",
          model: params.model,
          stop_reason: "tool_use",
          stop_sequence: null,
          content: [
            {
              type: "tool_use",
              id: "tool",
              name: "assign_categories",
              input: answer(products),
            },
          ],
          usage: {},
        } as never;
      },
    },
  };
}

function candidate(data: Record<string, unknown>) {
  return { data, sourceRow: 2, issues: [] };
}

describe("categorizeProducts", () => {
  it("returns one category or null per product, in order", async () => {
    const client = fakeClient(() => ({
      items: [
        { index: 1, category: "  Lácteos " },
        { index: 0, category: "Bebidas" },
        { index: 2, category: null },
        { index: 9, category: "Fuera" },
      ],
    }));
    const result = await categorizeProducts(
      env,
      [{ name: "Coca-Cola 600 ml" }, { name: "Leche" }, { name: "XJ-22" }],
      { client },
    );
    assert.deepEqual(result, ["Bebidas", "Lácteos", null]);
  });

  it("lists the store's categories and passes earlier batches' names on", async () => {
    const calls: MessageCreateParamsNonStreaming[] = [];
    const client = fakeClient(
      (products) => ({
        items: products.map((product) => ({
          index: product.index,
          category: product.name.startsWith("A") ? "Nueva" : null,
        })),
      }),
      calls,
    );
    const products = Array.from(
      { length: categorizationBatchSize + 1 },
      (_, index) => ({ name: index === 0 ? "Arroz" : `Producto ${index}` }),
    );
    const result = await categorizeProducts(env, products, {
      client,
      categories: ["Bebidas"],
    });
    assert.equal(result.length, products.length);
    assert.equal(result[0], "Nueva");
    assert.equal(calls.length, 2);
    assert.match(String(calls[0]?.messages[0]?.content), /\["Bebidas"\]/);
    assert.match(
      String(calls[1]?.messages[0]?.content),
      /\["Bebidas","Nueva"\]/,
    );
  });
});

describe("withPerceivedCategories", () => {
  it("fills in only named products without a category", async () => {
    const seen: string[] = [];
    const result = await withPerceivedCategories(
      [
        candidate({ name: "Leche", category: "Lácteos" }),
        candidate({ name: "Coca-Cola" }),
        candidate({ name: "  " }),
        candidate({ name: "Cosa rara", category: "" }),
      ],
      ["Bebidas"],
      async (products, categories) => {
        seen.push(...products.map((product) => product.name));
        assert.deepEqual(categories, ["Bebidas"]);
        return ["Bebidas", null];
      },
    );
    assert.deepEqual(seen, ["Coca-Cola", "Cosa rara"]);
    assert.deepEqual(
      result.map((item) => item.data.category),
      ["Lácteos", "Bebidas", undefined, ""],
    );
  });

  it("keeps the store within its category limit, dropping the least used names", async () => {
    const existing = Array.from(
      { length: maxProductCategories - 1 },
      (_, index) => `Categoría ${index}`,
    );
    const result = await withPerceivedCategories(
      [
        candidate({ name: "a" }),
        candidate({ name: "b" }),
        candidate({ name: "c" }),
        candidate({ name: "d" }),
      ],
      existing,
      async () => ["Rara", "Común", "Común", "categoría 0"],
    );
    assert.deepEqual(
      result.map((item) => item.data.category),
      [undefined, "Común", "Común", "categoría 0"],
    );
  });
});
