import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";

process.env.NODE_ENV = "test";

const { runAssistant, toModelMessages, systemPrompt } = await import(
  "../src/modules/whatsapp/assistant.ts"
);
const { validWebhookSignature, insideServiceWindow } = await import(
  "../src/services/whatsapp/messages.ts"
);
const { incomingText } = await import("../src/modules/whatsapp/service.ts");

const store = {
  name: "Anne & Mona",
  description: "Repostería",
  address: "Del parque 2c al sur",
  city: "Managua",
  phone: null,
  openingHours: [
    {
      days: ["monday" as const, "friday" as const],
      open: "08:00",
      close: "17:00",
    },
  ],
  currency: "NIO",
  acceptsCash: true,
  acceptsTransfer: true,
  transferBanks: ["BAC"],
  deliveryFee: 60,
  url: "https://chatelmarket.com/stores/anne-mona",
};

function message(
  content: Anthropic.ContentBlock[],
  stop: Anthropic.Message["stop_reason"],
): Anthropic.Message {
  return {
    id: "msg",
    type: "message",
    role: "assistant",
    model: "claude-haiku-5-5",
    content,
    stop_reason: stop,
    stop_sequence: null,
    usage: {
      input_tokens: 1,
      output_tokens: 1,
    },
  } as unknown as Anthropic.Message;
}

/** A fake client that answers with `responses` in order and records calls. */
function fakeClient(responses: Anthropic.Message[]) {
  const calls: Anthropic.MessageCreateParamsNonStreaming[] = [];
  return {
    calls,
    messages: {
      async create(params: Anthropic.MessageCreateParamsNonStreaming) {
        calls.push(structuredClone(params));
        const next = responses.shift();
        if (!next) throw new Error("No more responses");
        return next;
      },
    },
  };
}

describe("webhook signature", () => {
  it("accepts Meta's HMAC of the raw body and rejects anything else", () => {
    const body = '{"object":"whatsapp_business_account"}';
    const signature = `sha256=${createHmac("sha256", "secret").update(body).digest("hex")}`;
    assert.equal(validWebhookSignature(body, signature, "secret"), true);
    assert.equal(validWebhookSignature(`${body} `, signature, "secret"), false);
    assert.equal(validWebhookSignature(body, signature, "other"), false);
    assert.equal(validWebhookSignature(body, undefined, "secret"), false);
    assert.equal(validWebhookSignature(body, "sha256=zz", "secret"), false);
  });
});

describe("service window", () => {
  it("is open for 24 hours after the customer's last message", () => {
    const now = new Date("2026-12-17T12:00:00Z");
    assert.equal(insideServiceWindow(null, now), false);
    assert.equal(
      insideServiceWindow(new Date("2026-12-16T12:30:00Z"), now),
      true,
    );
    assert.equal(
      insideServiceWindow(new Date("2026-12-16T11:59:00Z"), now),
      false,
    );
  });
});

describe("incoming text", () => {
  it("reads text, captions, buttons and locations", () => {
    assert.equal(
      incomingText({
        from: "1",
        id: "a",
        type: "text",
        text: { body: "Hola" },
      }),
      "Hola",
    );
    assert.equal(
      incomingText({
        from: "1",
        id: "a",
        type: "image",
        image: { caption: "este" },
      }),
      "este",
    );
    assert.equal(incomingText({ from: "1", id: "a", type: "audio" }), null);
    assert.match(
      incomingText({
        from: "1",
        id: "a",
        type: "location",
        location: { latitude: 12.1, longitude: -86.2, name: "Casa" },
      }) ?? "",
      /Casa .*12\.1,-86\.2/,
    );
  });
});

describe("model messages", () => {
  it("alternates turns, starts and ends with the customer, marks notes", () => {
    const messages = toModelMessages([
      { author: "bot", kind: "text", body: "Bienvenido" },
      { author: "customer", kind: "text", body: "Hola" },
      { author: "customer", kind: "audio", body: null },
      { author: "bot", kind: "text", body: "¿En qué te ayudo?" },
      { author: "owner", kind: "text", body: "Hoy cerramos a las 3" },
      { author: "system", kind: "text", body: "Pedido #AB creado" },
      { author: "customer", kind: "text", body: "Gracias" },
    ]);
    assert.deepEqual(
      messages.map((m) => m.role),
      ["user", "assistant", "user"],
    );
    assert.match(
      String(messages[0]?.content),
      /Hola\n\[El cliente envió un mensaje de tipo "audio"/,
    );
    assert.match(
      String(messages[1]?.content),
      /\[El dueño de la tienda escribió: Hoy cerramos a las 3\]/,
    );
    assert.match(
      String(messages[2]?.content),
      /^\[Nota del sistema: Pedido #AB creado\]\nGracias$/,
    );
  });

  it("puts the owner's instructions in their own section", () => {
    const prompt = systemPrompt(store, "No hacemos envíos los domingos.");
    assert.match(
      prompt,
      /<indicaciones_del_dueno>\nNo hacemos envíos los domingos\.\n<\/indicaciones_del_dueno>/,
    );
    assert.match(prompt, /lunes, viernes: 08:00 a 17:00/);
    assert.match(prompt, /C\$60\.00/);
    assert.doesNotMatch(systemPrompt(store, "  "), /indicaciones_del_dueno/);
  });
});

describe("runAssistant", () => {
  it("runs tools and returns the final text", async () => {
    const client = fakeClient([
      message(
        [
          {
            type: "tool_use",
            id: "t1",
            name: "buscar_productos",
            input: { consulta: "pastel" },
          } as Anthropic.ToolUseBlock,
        ],
        "tool_use",
      ),
      message(
        [
          {
            type: "tool_use",
            id: "t2",
            name: "crear_pedido",
            input: {
              productos: [
                { producto_id: "p1", variante_id: null, cantidad: 2 },
              ],
              entrega: "delivery",
              direccion: "Casa",
              metodo_pago: "cash",
              nombre_cliente: "Ana",
              notas: null,
            },
          } as Anthropic.ToolUseBlock,
        ],
        "tool_use",
      ),
      message(
        [
          {
            type: "text",
            text: "Listo, pedido #ABC.",
            citations: null,
          } as Anthropic.TextBlock,
        ],
        "end_turn",
      ),
    ]);
    const searches: string[] = [];
    const ordersAsked: unknown[] = [];
    const result = await runAssistant({
      client,
      model: "claude-haiku-5-5",
      store,
      ownerInstructions: null,
      history: [
        { author: "customer", kind: "text", body: "Quiero 2 pasteles" },
      ],
      tools: {
        async searchProducts(query) {
          searches.push(query);
          return { productos: [{ id: "p1" }] };
        },
        async createOrder(order) {
          ordersAsked.push(order);
          return { ok: true, numero_pedido: "ABC" };
        },
        async handOff() {
          throw new Error("not expected");
        },
      },
    });
    assert.deepEqual(result, {
      reply: "Listo, pedido #ABC.",
      handedOff: false,
    });
    assert.deepEqual(searches, ["pastel"]);
    assert.deepEqual(ordersAsked, [
      {
        items: [{ productId: "p1", variantId: null, quantity: 2 }],
        fulfillment: "delivery",
        deliveryAddress: "Casa",
        paymentMethod: "cash",
        contactName: "Ana",
        notes: null,
      },
    ]);
    assert.equal(client.calls.length, 3);
    const last = client.calls[2];
    assert.equal(last?.model, "claude-haiku-5-5");
    // The tool turns are sent back: assistant content, then the results.
    assert.equal(last?.messages.length, 5);
    const results = last?.messages[4]
      ?.content as Anthropic.ToolResultBlockParam[];
    assert.equal(results[0]?.tool_use_id, "t2");
  });

  it("hands the chat over on a refusal", async () => {
    const client = fakeClient([message([], "refusal")]);
    const reasons: string[] = [];
    const result = await runAssistant({
      client,
      model: "m",
      store,
      ownerInstructions: null,
      history: [{ author: "customer", kind: "text", body: "..." }],
      tools: {
        searchProducts: async () => ({}),
        createOrder: async () => ({}),
        handOff: async (reason) => {
          reasons.push(reason);
        },
      },
    });
    assert.equal(result.handedOff, true);
    assert.equal(reasons.length, 1);
    assert.ok(result.reply);
  });

  it("answers nothing when the last message isn't the customer's", async () => {
    const client = fakeClient([]);
    const result = await runAssistant({
      client,
      model: "m",
      store,
      ownerInstructions: null,
      history: [
        { author: "customer", kind: "text", body: "Hola" },
        { author: "owner", kind: "text", body: "Hola, ¿qué buscás?" },
      ],
      tools: {
        searchProducts: async () => ({}),
        createOrder: async () => ({}),
        handOff: async () => {},
      },
    });
    assert.deepEqual(result, { reply: null, handedOff: false });
    assert.equal(client.calls.length, 0);
  });
});
