import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { describe, it } from "node:test";
import {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
} from "@anthropic-ai/sdk";
import type {
  BetaMessage,
  BetaMessageStreamParams,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { bytesToBase64 } from "../src/lib/ai/base64.ts";
import { createAnthropicClient } from "../src/lib/ai/client.ts";
import {
  AiExtractionError,
  toAiExtractionError,
} from "../src/lib/ai/errors.ts";
import {
  extractProductsFromImage,
  maxEncodedImageBytes,
  type ProductExtractionClient,
  productExtractionModel,
} from "../src/lib/ai/extract-products.ts";

const env = { ANTHROPIC_API_KEY: "test-key" };
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function message(
  overrides: Partial<BetaMessage> & { text?: string } = {},
): BetaMessage {
  const { text = '{"products":[]}', ...rest } = overrides;
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: productExtractionModel,
    content: [{ type: "text", text, citations: null }],
    stop_reason: "end_turn",
    stop_sequence: null,
    ...rest,
  } as BetaMessage;
}

/** A fake SDK client that records the request and answers or throws. */
function fakeClient(answer: BetaMessage | Error) {
  const calls: BetaMessageStreamParams[] = [];
  const client: ProductExtractionClient = {
    beta: {
      messages: {
        stream(params) {
          calls.push(params);
          return {
            finalMessage: async () => {
              if (answer instanceof Error) {
                throw answer;
              }
              return answer;
            },
          };
        },
      },
    },
  };
  return { client, calls };
}

async function extractionError(
  promise: Promise<unknown>,
): Promise<AiExtractionError> {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof AiExtractionError, String(error));
    return error;
  }
  assert.fail("expected an AiExtractionError");
}

describe("bytesToBase64", () => {
  it("matches Node's encoder, across chunk boundaries", () => {
    for (const size of [0, 1, 2, 3, 0x8000 - 1, 0x8000, 0x8000 * 3 + 7]) {
      const bytes = new Uint8Array(randomBytes(size));
      assert.equal(
        bytesToBase64(bytes),
        Buffer.from(bytes).toString("base64"),
        String(size),
      );
    }
  });

  it("encodes a multi-megabyte image without overflowing the stack", () => {
    const bytes = new Uint8Array(randomBytes(8 * 1024 * 1024));
    assert.equal(bytesToBase64(bytes), Buffer.from(bytes).toString("base64"));
  });
});

describe("createAnthropicClient", () => {
  it("refuses to build a client without an API key", () => {
    assert.throws(
      () => createAnthropicClient({ ANTHROPIC_API_KEY: undefined }),
      (error: unknown) =>
        error instanceof AiExtractionError &&
        error.code === "NOT_CONFIGURED" &&
        error.retryable === false,
    );
  });
});

describe("extractProductsFromImage", () => {
  it("sends the image first, then the prompt, with the products schema", async () => {
    const { client, calls } = fakeClient(message());
    await extractProductsFromImage(env, png, "image/png", { client });

    assert.equal(calls.length, 1);
    const params = calls[0];
    assert.ok(params);
    assert.equal(params.model, "claude-sonnet-5-5");
    assert.equal(params.fallbacks, "default");
    assert.deepEqual(params.betas, ["server-side-fallback-2026-07-01"]);
    assert.equal(params.tool_choice, undefined);

    const [turn] = params.messages;
    assert.ok(turn && Array.isArray(turn.content));
    const [image, text] = turn.content;
    assert.deepEqual(image, {
      type: "image",
      source: {
        type: "base64",
        media_type: "image/png",
        data: Buffer.from(png).toString("base64"),
      },
    });
    assert.equal(text?.type, "text");
    if (text?.type === "text") {
      assert.match(text.text, /Never invent a product/);
      assert.match(text.text, /Never guess a price/);
    }

    const format = params.output_config?.format;
    assert.equal(format?.type, "json_schema");
    const schema = JSON.stringify(format?.schema);
    for (const field of ["name", "description", "price", "currency", "sku"]) {
      assert.ok(schema.includes(`"${field}"`), field);
    }
    assert.ok(schema.includes('"enum":["NIO","USD"]'));
    assert.ok(!schema.includes("minLength") && !schema.includes("minimum"));
  });

  it("asks for a category and lists the store's categories as quoted data", async () => {
    const plain = fakeClient(message());
    await extractProductsFromImage(env, png, "image/png", {
      client: plain.client,
    });
    const promptOf = (params: BetaMessageStreamParams | undefined) => {
      const content = params?.messages[0]?.content;
      const text = Array.isArray(content) ? content[1] : undefined;
      return text?.type === "text" ? text.text : "";
    };
    const schema = JSON.stringify(
      plain.calls[0]?.output_config?.format?.schema,
    );
    assert.ok(schema.includes('"category"'));
    assert.match(promptOf(plain.calls[0]), /section heading/);
    assert.doesNotMatch(promptOf(plain.calls[0]), /already has these/);

    const withCategories = fakeClient(message());
    await extractProductsFromImage(env, png, "image/png", {
      client: withCategories.client,
      categories: ["Bebidas", " Postres ", "Bebidas", ""],
    });
    const prompt = promptOf(withCategories.calls[0]);
    assert.match(prompt, /already has these product categories/);
    assert.ok(prompt.endsWith('["Bebidas","Postres"]'), prompt.slice(-60));
  });

  it("returns the products exactly as the model reported them", async () => {
    const products = [
      { name: "Café molido 400 g", price: 180, currency: "NIO" },
      { name: "Taza", price: -5 },
      { name: "Sin precio" },
    ];
    const { client } = fakeClient(
      message({ text: JSON.stringify({ products }) }),
    );
    assert.deepEqual(
      await extractProductsFromImage(env, png, "image/png", { client }),
      products,
    );
  });

  it("joins text blocks and ignores thinking blocks", async () => {
    const { client } = fakeClient(
      message({
        content: [
          { type: "thinking", thinking: "", signature: "sig" },
          { type: "text", text: '{"products":[{"na', citations: null },
          { type: "text", text: 'me":"Pan"}]}', citations: null },
        ],
      } as Partial<BetaMessage>),
    );
    assert.deepEqual(
      await extractProductsFromImage(env, png, "image/png", { client }),
      [{ name: "Pan" }],
    );
  });

  it("rejects unsupported and oversized images before calling the API", async () => {
    const { client, calls } = fakeClient(message());

    const pdf = await extractionError(
      extractProductsFromImage(env, png, "application/pdf", { client }),
    );
    assert.equal(pdf.code, "UNSUPPORTED_IMAGE");
    assert.equal(pdf.retryable, false);

    const tooBig = new Uint8Array(
      Math.ceil((maxEncodedImageBytes * 3) / 4) + 3,
    );
    const large = await extractionError(
      extractProductsFromImage(env, tooBig, "image/jpeg", { client }),
    );
    assert.equal(large.code, "IMAGE_TOO_LARGE");
    assert.equal(large.retryable, false);

    assert.equal(calls.length, 0);
  });

  it("reports refusals, truncation, and malformed output as not retryable", async () => {
    const cases: [BetaMessage, string][] = [
      [message({ stop_reason: "refusal", text: "" }), "REFUSED"],
      [
        message({ stop_reason: "max_tokens", text: '{"products":[' }),
        "TRUNCATED",
      ],
      [message({ text: "not json" }), "INVALID_OUTPUT"],
      [message({ text: '{"items":[]}' }), "INVALID_OUTPUT"],
    ];
    for (const [answer, code] of cases) {
      const { client } = fakeClient(answer);
      const error = await extractionError(
        extractProductsFromImage(env, png, "image/png", { client }),
      );
      assert.equal(error.code, code);
      assert.equal(error.retryable, false, code);
    }
  });

  it("wraps SDK errors with status and retryable", async () => {
    const headers = new Headers();
    const cases: [Error, string, number | null, boolean][] = [
      [
        APIError.generate(
          429,
          {
            type: "error",
            error: { type: "rate_limit_error", message: "slow down" },
          },
          undefined,
          headers,
        ),
        "RATE_LIMITED",
        429,
        true,
      ],
      [
        APIError.generate(
          529,
          {
            type: "error",
            error: { type: "overloaded_error", message: "busy" },
          },
          undefined,
          headers,
        ),
        "OVERLOADED",
        529,
        true,
      ],
      [
        APIError.generate(
          500,
          { type: "error", error: { type: "api_error", message: "oops" } },
          undefined,
          headers,
        ),
        "SERVER_ERROR",
        500,
        true,
      ],
      [
        APIError.generate(503, undefined, "unavailable", headers),
        "SERVER_ERROR",
        503,
        true,
      ],
      [
        // How the SDK raises an error event in the middle of a stream.
        new APIError(
          undefined,
          {
            type: "error",
            error: { type: "overloaded_error", message: "busy" },
          },
          undefined,
          headers,
          "overloaded_error",
        ),
        "OVERLOADED",
        null,
        true,
      ],
      [
        new APIConnectionError({ message: "reset" }),
        "CONNECTION_FAILED",
        null,
        true,
      ],
      [new APIConnectionTimeoutError(), "CONNECTION_FAILED", null, true],
      [
        APIError.generate(
          400,
          {
            type: "error",
            error: { type: "invalid_request_error", message: "bad" },
          },
          undefined,
          headers,
        ),
        "REQUEST_REJECTED",
        400,
        false,
      ],
      [
        APIError.generate(
          401,
          {
            type: "error",
            error: { type: "authentication_error", message: "key" },
          },
          undefined,
          headers,
        ),
        "REQUEST_REJECTED",
        401,
        false,
      ],
      [
        APIError.generate(413, undefined, "too large", headers),
        "REQUEST_REJECTED",
        413,
        false,
      ],
      [new TypeError("boom"), "UNKNOWN", null, false],
    ];

    for (const [thrown, code, status, retryable] of cases) {
      const { client } = fakeClient(thrown);
      const error = await extractionError(
        extractProductsFromImage(env, png, "image/png", { client }),
      );
      assert.equal(error.code, code, `${thrown.constructor.name} ${status}`);
      assert.equal(error.status, status, code);
      assert.equal(error.retryable, retryable, code);
      assert.equal(error.cause, thrown);
    }
  });

  it("passes an existing AiExtractionError through unchanged", () => {
    const original = new AiExtractionError({
      code: "TRUNCATED",
      message: "x",
      retryable: false,
    });
    assert.equal(toAiExtractionError(original), original);
  });
});
