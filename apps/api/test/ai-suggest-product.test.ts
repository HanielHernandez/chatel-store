import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  BetaMessage,
  BetaMessageStreamParams,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { AiExtractionError } from "../src/lib/ai/errors.ts";
import type { ProductExtractionClient } from "../src/lib/ai/extract-products.ts";
import {
  parseSuggestion,
  suggestProductFromImage,
} from "../src/lib/ai/suggest-product.ts";

const env = { ANTHROPIC_API_KEY: "test-key" };
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function fakeClient(output: unknown) {
  const calls: BetaMessageStreamParams[] = [];
  const client: ProductExtractionClient = {
    beta: {
      messages: {
        stream(params) {
          calls.push(params);
          return {
            finalMessage: async () =>
              ({
                content: [
                  {
                    type: "text",
                    text: JSON.stringify(output),
                    citations: null,
                  },
                ],
                stop_reason: "end_turn",
              }) as unknown as BetaMessage,
          };
        },
      },
    },
  };
  return { client, calls };
}

describe("parseSuggestion", () => {
  it("keeps only usable values and normalizes them", () => {
    const result = parseSuggestion({
      name: "  Camisa   polo ",
      description: "Camisa de algodón.",
      category: "Ropa",
      colors: ["Rojo", "rojo", "", 5, "Azul"],
      sizes: [],
      suggestedPrice: 249.999,
      confidence: "high",
    });
    assert.equal(result.name, "Camisa polo");
    assert.deepEqual(result.colors, ["Rojo", "Azul"]);
    assert.equal(result.suggestedPrice, 250);
    assert.equal(result.brand, null);
  });

  it("drops bad prices and unknown confidence instead of failing", () => {
    const result = parseSuggestion({
      name: "Taza",
      suggestedPrice: -3,
      confidence: "certain",
    });
    assert.equal(result.suggestedPrice, null);
    assert.equal(result.confidence, "low");
  });

  it("returns nothing but low confidence when no product is named", () => {
    const result = parseSuggestion({
      name: "",
      category: "Ropa",
      suggestedPrice: 10,
      confidence: "high",
    });
    assert.equal(result.category, null);
    assert.equal(result.suggestedPrice, null);
    assert.equal(result.confidence, "low");
  });

  it("survives output that is not an object", () => {
    assert.equal(parseSuggestion("nope").name, "");
  });
});

describe("suggestProductFromImage", () => {
  it("sends the image, categories and currency, and cleans the answer", async () => {
    const { client, calls } = fakeClient({ name: "Taza", category: "Hogar" });
    const result = await suggestProductFromImage(env, png, "image/png", {
      client,
      categories: ["Hogar", "Hogar", " "],
      currency: "NIO",
    });
    assert.equal(result.name, "Taza");
    const content = calls[0]?.messages[0]?.content;
    assert.ok(Array.isArray(content));
    const prompt = content.find((block) => block.type === "text");
    assert.ok(prompt && "text" in prompt);
    assert.match(prompt.text, /NIO/);
    assert.match(prompt.text, /\["Hogar"\]/);
  });

  it("rejects an unsupported image type without calling the API", async () => {
    const { client, calls } = fakeClient({});
    await assert.rejects(
      suggestProductFromImage(env, png, "image/bmp", {
        client,
        currency: "NIO",
      }),
      (error: unknown) =>
        error instanceof AiExtractionError &&
        error.code === "UNSUPPORTED_IMAGE",
    );
    assert.equal(calls.length, 0);
  });
});
