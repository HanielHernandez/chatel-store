import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

// Configure WhatsApp before the env module loads; not "test", which skips sending.
process.env.NODE_ENV = "development";
process.env.WHATSAPP_ACCESS_TOKEN = "test-token";
process.env.WHATSAPP_PHONE_NUMBER_ID = "1234567890";
process.env.WHATSAPP_TIMEOUT_MS = "500";

const {
  sendNewOrderWhatsApp,
  shortOrderNumber,
  templateParameters,
  toWhatsAppNumber,
} = await import("../src/services/whatsapp/new-order.ts");

const order = {
  to: "8888 7777",
  storeName: "Anne & Mona",
  orderId: "3f2a9c1e-0000-4000-8000-000000000000",
  contactName: "Ana\nCliente",
  contactPhone: "+505 8888 8888",
  fulfillment: "delivery" as const,
  deliveryAddress: "Del parque   1c al sur",
  notes: "Tocar\tel timbre",
  currency: "NIO",
  subtotal: 30.3,
  items: [
    { name: "Café", quantity: 3, lineTotal: 30.3 },
    { name: "Pan", quantity: 1, lineTotal: 0 },
  ],
};

const realFetch = globalThis.fetch;
const realError = console.error;
afterEach(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
});

describe("WhatsApp order message", () => {
  it("normalizes store numbers", () => {
    assert.equal(toWhatsAppNumber("8888-7777"), "50588887777");
    assert.equal(toWhatsAppNumber("+505 8888 7777"), "50588887777");
    assert.equal(toWhatsAppNumber("00 1 415 555 0100"), "14155550100");
    assert.equal(toWhatsAppNumber("123"), null);
  });

  it("builds one-line template parameters", () => {
    const params = templateParameters(order).map((p) => p.text);
    assert.deepEqual(params, [
      "Anne & Mona",
      shortOrderNumber(order.orderId),
      "Ana Cliente",
      "+505 8888 8888",
      "3 × Café (NIO 30.30); 1 × Pan (NIO 0.00)",
      "NIO 30.30",
      "Entrega a domicilio: Del parque 1c al sur. Notas: Tocar el timbre",
    ]);
    assert.equal(shortOrderNumber(order.orderId), "3F2A9C1E");
  });

  it("sends the template to the store's number", async () => {
    let request: { url: string; init: RequestInit } | null = null;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      request = { url, init };
      return Response.json({ messages: [{ id: "wamid.1" }] });
    }) as typeof fetch;

    const result = await sendNewOrderWhatsApp(order);
    assert.deepEqual(result, { sent: true, messageId: "wamid.1" });
    assert.ok(request);
    const { url, init } = request as { url: string; init: RequestInit };
    assert.equal(url, "https://graph.facebook.com/v23.0/1234567890/messages");
    assert.equal(
      (init.headers as Record<string, string>).authorization,
      "Bearer test-token",
    );
    const body = JSON.parse(String(init.body));
    assert.equal(body.to, "50588887777");
    assert.equal(body.type, "template");
    assert.equal(body.template.name, "nuevo_pedido");
    assert.equal(body.template.language.code, "es");
    assert.equal(body.template.components[0].parameters.length, 7);
  });

  it("returns failed, without throwing, on an API error", async () => {
    console.error = () => {};
    globalThis.fetch = (async () =>
      Response.json(
        { error: { code: 131026 } },
        { status: 400 },
      )) as typeof fetch;
    assert.deepEqual(await sendNewOrderWhatsApp(order), {
      sent: false,
      reason: "failed",
    });
  });

  it("gives up after the timeout instead of waiting", async () => {
    console.error = () => {};
    globalThis.fetch = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () =>
          reject(init.signal?.reason),
        );
      })) as typeof fetch;
    // AbortSignal.timeout doesn't keep the process alive on its own.
    const keepAlive = setTimeout(() => {}, 5000);
    const started = Date.now();
    const result = await sendNewOrderWhatsApp(order);
    clearTimeout(keepAlive);
    assert.deepEqual(result, { sent: false, reason: "timeout" });
    assert.ok(Date.now() - started < 2000);
  });

  it("skips an invalid store number without calling the API", async () => {
    let called = false;
    globalThis.fetch = (async () => {
      called = true;
      return Response.json({});
    }) as typeof fetch;
    const warn = console.warn;
    console.warn = () => {};
    const result = await sendNewOrderWhatsApp({ ...order, to: "12" });
    console.warn = warn;
    assert.deepEqual(result, { sent: false, reason: "invalid_number" });
    assert.equal(called, false);
  });
});

describe("runInBackground", async () => {
  const { Hono } = await import("hono");
  const { runInBackground } = await import("../src/http/background.ts");

  it("hands the work to waitUntil on Workers and answers first", async () => {
    let resolveWork: () => void = () => {};
    const work = new Promise<void>((resolve) => {
      resolveWork = resolve;
    });
    const app = new Hono();
    app.get("/", (c) => {
      runInBackground(c, work);
      return c.text("ok");
    });
    const waited: Promise<unknown>[] = [];
    const ctx = {
      waitUntil: (promise: Promise<unknown>) => waited.push(promise),
      passThroughOnException: () => {},
      props: {},
    };
    const response = await app.request("/", {}, {}, ctx);
    assert.equal(await response.text(), "ok");
    assert.equal(waited.length, 1);
    resolveWork();
    await waited[0];
  });

  it("runs without an execution context and swallows failures", async () => {
    const app = new Hono();
    app.get("/", (c) => {
      runInBackground(c, Promise.reject(new Error("boom")));
      return c.text("ok");
    });
    const response = await app.request("/");
    assert.equal(response.status, 200);
  });
});
