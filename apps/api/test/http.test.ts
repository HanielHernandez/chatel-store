import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Hono } from "hono";
import { z } from "zod";

process.env.NODE_ENV = "test";

const { parseEnv } = await import("../src/config/env.ts");
const { ok } = await import("../src/http/respond.ts");
const { validate } = await import("../src/http/validate.ts");
const { app } = await import("../src/app.ts");

describe("system routes", () => {
  it("returns the success envelope", async () => {
    const response = await app.request("/health");

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { data: { ok: true } });
  });

  it("returns the error envelope for unknown routes", async () => {
    const response = await app.request("/missing");

    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), {
      error: { code: "NOT_FOUND", message: "Not found" },
    });
  });
});

describe("request validation", () => {
  it("returns field errors for an invalid body", async () => {
    const api = new Hono();
    api.post("/echo", validate("json", z.object({ name: z.string() })), (c) => {
      return ok(c, c.req.valid("json"));
    });

    const response = await api.request("/echo", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });

    assert.equal(response.status, 400);
    const body = (await response.json()) as {
      error: { code: string; details: { fieldErrors: { name?: string[] } } };
    };
    assert.equal(body.error.code, "VALIDATION_ERROR");
    assert.ok(body.error.details.fieldErrors.name?.length);
  });
});

describe("environment", () => {
  it("rejects an invalid port", () => {
    assert.throws(() => parseEnv({ PORT: "0" }));
  });
});
