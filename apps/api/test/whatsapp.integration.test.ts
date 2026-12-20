import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { and, desc, eq, inArray } from "drizzle-orm";

process.env.NODE_ENV = "test";
process.env.WHATSAPP_APP_SECRET = "test-app-secret";
process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = "test-verify-token";

const { app } = await import("../src/app.ts");
const { auth } = await import("../src/auth/auth.ts");
const { ROLES } = await import("../src/auth/roles.ts");
const { db, pool } = await import("../src/db/client.ts");
const { user } = await import("../src/db/schema/auth.ts");
const { categories, products, stores } = await import(
  "../src/db/schema/catalog.ts"
);
const { notifications } = await import("../src/db/schema/notifications.ts");
const { orders } = await import("../src/db/schema/orders.ts");
const { storeFeatureFlags } = await import("../src/db/schema/features.ts");
const { whatsappChannels, whatsappConversations, whatsappMessages } =
  await import("../src/db/schema/whatsapp.ts");
const { answerCustomerMessage } = await import(
  "../src/modules/whatsapp/service.ts"
);

const origin = "http://localhost:3001";
const password = "test-password-1";

const ready = await pool
  .query('select 1 from "whatsapp_message" limit 1')
  .then(() => true)
  .catch(() => false);

function sign(body: string): string {
  return `sha256=${createHmac("sha256", "test-app-secret").update(body).digest("hex")}`;
}

function toolUse(name: string, input: unknown): Anthropic.Message {
  return {
    id: "m",
    type: "message",
    role: "assistant",
    model: "claude-haiku-5-5",
    content: [{ type: "tool_use", id: `t-${randomUUID()}`, name, input }],
    stop_reason: "tool_use",
    stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1 },
  } as unknown as Anthropic.Message;
}

function text(value: string): Anthropic.Message {
  return {
    id: "m",
    type: "message",
    role: "assistant",
    model: "claude-haiku-5-5",
    content: [{ type: "text", text: value, citations: null }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1 },
  } as unknown as Anthropic.Message;
}

function fakeClient(responses: Anthropic.Message[]) {
  const toolResults: string[] = [];
  return {
    toolResults,
    messages: {
      async create(params: Anthropic.MessageCreateParamsNonStreaming) {
        const last = params.messages.at(-1);
        if (Array.isArray(last?.content)) {
          for (const block of last.content) {
            if (block.type === "tool_result") {
              toolResults.push(String(block.content));
            }
          }
        }
        const next = responses.shift();
        if (!next) throw new Error("No more responses");
        return next;
      },
    },
  };
}

describe("WhatsApp assistant", {
  skip: ready ? false : "WhatsApp tables are not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const categoryId = randomUUID();
  const storeId = randomUUID();
  const productId = randomUUID();
  const phoneNumberId = `9${Date.now()}`;
  const customer = `50588${String(Date.now()).slice(-6)}`;
  const userIds: string[] = [];
  let ownerId = "";
  let ownerCookie = "";

  function webhookBody(id: string, body: string) {
    return JSON.stringify({
      object: "whatsapp_business_account",
      entry: [
        {
          id: "waba",
          changes: [
            {
              field: "messages",
              value: {
                messaging_product: "whatsapp",
                metadata: {
                  display_phone_number: "15551234567",
                  phone_number_id: phoneNumberId,
                },
                contacts: [{ profile: { name: "Ana" }, wa_id: customer }],
                messages: [
                  {
                    from: customer,
                    id,
                    timestamp: String(Math.floor(Date.now() / 1000)),
                    type: "text",
                    text: { body },
                  },
                ],
              },
            },
          ],
        },
      ],
    });
  }

  async function postWebhook(body: string, signature = sign(body)) {
    return app.request("/webhooks/whatsapp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": signature,
      },
      body,
    });
  }

  async function conversation() {
    const [row] = await db
      .select()
      .from(whatsappConversations)
      .where(eq(whatsappConversations.storeId, storeId));
    assert.ok(row);
    return row;
  }

  async function lastMessageId(conversationId: string) {
    const [row] = await db
      .select({ id: whatsappMessages.id })
      .from(whatsappMessages)
      .where(eq(whatsappMessages.conversationId, conversationId))
      .orderBy(desc(whatsappMessages.id))
      .limit(1);
    assert.ok(row);
    return row.id;
  }

  before(async () => {
    const email = `wa-own-${stamp}@chatel.test`;
    const owner = await auth.api.createUser({
      body: { email, password, name: "Owner", role: ROLES.BUSINESS_OWNER },
    });
    ownerId = owner.user.id;
    userIds.push(ownerId);
    const signIn = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
    });
    ownerCookie = signIn.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
    await db.insert(categories).values({ id: categoryId, name: `WA ${stamp}` });
    await db.insert(stores).values({
      id: storeId,
      name: `Pastelería ${stamp}`,
      slug: `wa-${stamp}`,
      email: `wa-${stamp}@chatel.test`,
      categoryId,
      ownerUserId: ownerId,
      status: "ACTIVE",
      deliveryFee: 50,
    });
    await db.insert(products).values({
      id: productId,
      storeId,
      name: `Pastel de chocolate ${stamp}`,
      price: 300,
      currency: "NIO",
      status: "ACTIVE",
      stock: 5,
    });
    await db.insert(storeFeatureFlags).values({ flagKey: "whatsapp", storeId });
    // Off while webhooks arrive, so no real model is called in the background.
    await db.insert(whatsappChannels).values({
      id: randomUUID(),
      storeId,
      phoneNumberId,
      botEnabled: false,
    });
  });

  after(async () => {
    await db.delete(orders).where(eq(orders.storeId, storeId));
    await db
      .delete(whatsappChannels)
      .where(eq(whatsappChannels.storeId, storeId));
    await db.delete(products).where(eq(products.storeId, storeId));
    await db.delete(stores).where(eq(stores.id, storeId));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.delete(user).where(inArray(user.id, userIds));
  });

  it("answers Meta's verification only with the right token", async () => {
    const good = await app.request(
      "/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=test-verify-token&hub.challenge=12345",
    );
    assert.equal(good.status, 200);
    assert.equal(await good.text(), "12345");
    const bad = await app.request(
      "/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1",
    );
    assert.equal(bad.status, 403);
  });

  it("stores signed messages once and rejects unsigned ones", async () => {
    const body = webhookBody(`wamid.${stamp}.1`, "Hola, ¿tienen pasteles?");
    assert.equal((await postWebhook(body, "sha256=00")).status, 401);
    assert.equal((await postWebhook(body)).status, 200);
    assert.equal((await postWebhook(body)).status, 200); // Meta retries
    const row = await conversation();
    assert.equal(row.waId, customer);
    assert.equal(row.customerName, "Ana");
    assert.equal(row.mode, "bot");
    const messages = await db
      .select()
      .from(whatsappMessages)
      .where(eq(whatsappMessages.conversationId, row.id));
    assert.equal(messages.length, 1);
    assert.equal(messages[0]?.body, "Hola, ¿tienen pasteles?");
  });

  it("searches, creates an order and replies", async () => {
    await db
      .update(whatsappChannels)
      .set({ botEnabled: true })
      .where(eq(whatsappChannels.storeId, storeId));
    const row = await conversation();
    const client = fakeClient([
      toolUse("buscar_productos", { consulta: "pastel chocolate" }),
      toolUse("crear_pedido", {
        productos: [{ producto_id: productId, variante_id: null, cantidad: 2 }],
        entrega: "delivery",
        direccion: "Del parque 1c al norte",
        metodo_pago: "cash",
        nombre_cliente: "Ana López",
        notas: null,
      }),
      text("¡Listo! Tu pedido fue creado."),
    ]);
    await answerCustomerMessage(
      {
        conversationId: row.id,
        messageId: await lastMessageId(row.id),
        answerable: true,
      },
      { delayMs: 0, client },
    );

    const search = JSON.parse(client.toolResults[0] ?? "{}");
    assert.equal(search.productos[0]?.id, productId);
    assert.equal(search.productos[0]?.precio, 300);
    const created = JSON.parse(client.toolResults[1] ?? "{}");
    assert.equal(created.ok, true, client.toolResults[1]);

    const [order] = await db
      .select()
      .from(orders)
      .where(eq(orders.storeId, storeId));
    assert.ok(order);
    assert.equal(order.source, "whatsapp");
    assert.equal(order.customerId, null);
    assert.equal(order.whatsappConversationId, row.id);
    assert.equal(order.contactPhone, `+${customer}`);
    assert.equal(order.contactName, "Ana López");
    assert.equal(order.subtotal, 600);
    assert.equal(order.deliveryFee, 50);

    const [notice] = await db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, ownerId),
          eq(notifications.type, "order_new"),
        ),
      );
    assert.equal(notice?.data.source, "whatsapp");

    const messages = await db
      .select()
      .from(whatsappMessages)
      .where(eq(whatsappMessages.conversationId, row.id))
      .orderBy(whatsappMessages.id);
    assert.deepEqual(
      messages.map((m) => m.author),
      ["customer", "system", "bot"],
    );
    assert.equal(messages.at(-1)?.body, "¡Listo! Tu pedido fue creado.");
    assert.equal(messages.at(-1)?.status, "sent");
  });

  it("tells the buyer on WhatsApp when the store accepts", async () => {
    const [order] = await db
      .select()
      .from(orders)
      .where(eq(orders.storeId, storeId));
    assert.ok(order);
    const response = await app.request(`/api/orders/${order.id}/status`, {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        origin,
        cookie: ownerCookie,
      },
      body: JSON.stringify({ status: "accepted" }),
    });
    assert.equal(response.status, 200);
    const body = (await response.json()) as { data: { source: string } };
    assert.equal(body.data.source, "whatsapp");
    await new Promise((done) => setTimeout(done, 300));
    const row = await conversation();
    const [last] = await db
      .select()
      .from(whatsappMessages)
      .where(eq(whatsappMessages.conversationId, row.id))
      .orderBy(desc(whatsappMessages.id))
      .limit(1);
    assert.match(last?.body ?? "", /aceptó tu pedido/);
  });

  it("hands the chat to the owner, who sees it, writes and gives it back", async () => {
    const body = webhookBody(`wamid.${stamp}.2`, "Quiero hablar con alguien");
    assert.equal((await postWebhook(body)).status, 200);
    const row = await conversation();
    const client = fakeClient([
      toolUse("pasar_a_humano", { motivo: "Pidió hablar con una persona" }),
      text("Te paso con alguien de la tienda."),
    ]);
    await answerCustomerMessage(
      {
        conversationId: row.id,
        messageId: await lastMessageId(row.id),
        answerable: true,
      },
      { delayMs: 0, client },
    );
    assert.equal((await conversation()).mode, "human");
    const [handoff] = await db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, ownerId),
          eq(notifications.type, "whatsapp_handoff"),
        ),
      );
    assert.equal(handoff?.data.conversationId, row.id);

    // In human mode the assistant stays quiet.
    const silent = fakeClient([]);
    await answerCustomerMessage(
      {
        conversationId: row.id,
        messageId: await lastMessageId(row.id),
        answerable: true,
      },
      { delayMs: 0, client: silent },
    );

    const headers = {
      "content-type": "application/json",
      origin,
      cookie: ownerCookie,
    };
    const list = await app.request(
      `/api/whatsapp/stores/${storeId}/conversations`,
      { headers },
    );
    assert.equal(list.status, 200);
    const listed = (await list.json()) as {
      data: {
        items: {
          id: string;
          unread: number;
          mode: string;
          windowOpen: boolean;
        }[];
      };
    };
    assert.equal(listed.data.items[0]?.id, row.id);
    assert.equal(listed.data.items[0]?.unread, 2);
    assert.equal(listed.data.items[0]?.windowOpen, true);

    const detail = await app.request(`/api/whatsapp/conversations/${row.id}`, {
      headers,
    });
    const opened = (await detail.json()) as {
      data: {
        messages: unknown[];
        orders: { status: string }[];
        handoffReason: string;
      };
    };
    assert.equal(opened.data.orders[0]?.status, "accepted");
    assert.equal(opened.data.handoffReason, "Pidió hablar con una persona");

    const sent = await app.request(
      `/api/whatsapp/conversations/${row.id}/messages`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ text: "Hola Ana, soy Mona." }),
      },
    );
    assert.equal(sent.status, 201);

    const back = await app.request(`/api/whatsapp/conversations/${row.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ mode: "bot" }),
    });
    assert.equal(back.status, 200);
    assert.equal((await conversation()).mode, "bot");

    const again = await app.request(
      `/api/whatsapp/stores/${storeId}/conversations`,
      { headers },
    );
    const reread = (await again.json()) as {
      data: { items: { unread: number }[] };
    };
    assert.equal(reread.data.items[0]?.unread, 0);
  });

  it("lets the owner change the assistant but not link numbers", async () => {
    const headers = {
      "content-type": "application/json",
      origin,
      cookie: ownerCookie,
    };
    const saved = await app.request(`/api/whatsapp/stores/${storeId}/channel`, {
      method: "PUT",
      headers,
      body: JSON.stringify({
        botEnabled: false,
        instructions: "Solo efectivo.",
      }),
    });
    assert.equal(saved.status, 200);
    const channel = (await saved.json()) as {
      data: {
        botEnabled: boolean;
        instructions: string;
        connected: boolean;
        webhookReady: boolean;
      };
    };
    assert.equal(channel.data.botEnabled, false);
    assert.equal(channel.data.instructions, "Solo efectivo.");
    assert.equal(channel.data.webhookReady, true);

    const link = await app.request(`/api/whatsapp/stores/${storeId}/channel`, {
      method: "PUT",
      headers,
      body: JSON.stringify({ phoneNumberId: "123456789" }),
    });
    assert.equal(link.status, 403);
  });
});
