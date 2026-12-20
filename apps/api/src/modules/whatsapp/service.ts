import { randomUUID } from "node:crypto";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  sql,
} from "drizzle-orm";
import { isAdminRole } from "../../auth/roles.js";
import type { AuthUser } from "../../auth/session.js";
import { env } from "../../config/env.js";
import { db } from "../../db/client.js";
import { products, productVariants, stores } from "../../db/schema/catalog.js";
import { notifications } from "../../db/schema/notifications.js";
import { orders } from "../../db/schema/orders.js";
import {
  type ConversationMode,
  type MessageAuthor,
  whatsappChannels,
  whatsappConversations,
  whatsappMessages,
} from "../../db/schema/whatsapp.js";
import { ApiError } from "../../http/errors.js";
import type { Page } from "../../http/list-query.js";
import { createAnthropicClient } from "../../lib/ai/client.js";
import { searchStoreProducts } from "../../services/search/products.js";
import {
  insideServiceWindow,
  sendWhatsAppText,
} from "../../services/whatsapp/messages.js";
import { shortOrderNumber } from "../../services/whatsapp/new-order.js";
import { isFeatureEnabled, requireFeature } from "../feature-flags/service.js";
import { createOrderSchema } from "../orders/schemas.js";
import { placeWhatsAppOrder } from "../orders/service.js";
import { canManageStore } from "../stores/access.js";
import {
  type AssistantClient,
  type AssistantOrderRequest,
  type AssistantStore,
  historyLimit,
  runAssistant,
} from "./assistant.js";
import type {
  ChannelResponse,
  ConversationDetailResponse,
  ConversationSummaryResponse,
  IncomingMessage,
  ListConversationsQuery,
  MessageResponse,
  UpdateChannelInput,
  WebhookPayload,
} from "./schemas.js";

type ConversationRow = typeof whatsappConversations.$inferSelect;
type ChannelRow = typeof whatsappChannels.$inferSelect;
type MessageRow = typeof whatsappMessages.$inferSelect;

// ---------------------------------------------------------------------------
// Incoming messages (webhook)
// ---------------------------------------------------------------------------

/** A customer message that was stored and may need an answer. */
export type NewCustomerMessage = {
  conversationId: string;
  messageId: number;
  /** Reactions and the like are kept but never answered. */
  answerable: boolean;
};

/** The text of a message: its body, caption, button or a location. */
export function incomingText(message: IncomingMessage): string | null {
  switch (message.type) {
    case "text":
      return message.text?.body ?? null;
    case "image":
    case "video":
    case "document":
      return message[message.type]?.caption ?? null;
    case "button":
      return message.button?.text ?? null;
    case "interactive":
      return (
        message.interactive?.button_reply?.title ??
        message.interactive?.list_reply?.title ??
        null
      );
    case "location": {
      const place = message.location;
      if (!place) return null;
      const label = [place.name, place.address].filter(Boolean).join(", ");
      return `Ubicación compartida: ${label ? `${label} ` : ""}(https://maps.google.com/?q=${place.latitude},${place.longitude})`;
    }
    case "reaction":
      return message.reaction?.emoji ?? null;
    default:
      return null;
  }
}

/**
 * Stores the customer messages of one webhook call, once each (Meta
 * retries deliveries), and returns the new ones. Messages to a number that
 * no store uses are ignored. Delivery statuses are not kept yet.
 */
export async function receiveWebhook(
  payload: WebhookPayload,
): Promise<NewCustomerMessage[]> {
  const stored: NewCustomerMessage[] = [];
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      const phoneNumberId = value?.metadata?.phone_number_id;
      if (!value?.messages?.length || !phoneNumberId) continue;

      const [channel] = await db
        .select()
        .from(whatsappChannels)
        .where(eq(whatsappChannels.phoneNumberId, phoneNumberId))
        .limit(1);
      if (!channel) {
        console.warn(
          `WhatsApp message for number ${phoneNumberId}, which no store uses.`,
        );
        continue;
      }
      const display = value.metadata?.display_phone_number;
      if (display && display !== channel.displayPhone) {
        await db
          .update(whatsappChannels)
          .set({ displayPhone: display.slice(0, 30) })
          .where(eq(whatsappChannels.id, channel.id));
      }

      for (const message of value.messages) {
        const name =
          value.contacts?.find((contact) => contact.wa_id === message.from)
            ?.profile?.name ?? null;
        const saved = await storeIncoming(channel, message, name);
        if (saved) stored.push(saved);
      }
    }
  }
  return stored;
}

async function storeIncoming(
  channel: ChannelRow,
  message: IncomingMessage,
  customerName: string | null,
): Promise<NewCustomerMessage | null> {
  const sentAt = message.timestamp
    ? new Date(Number(message.timestamp) * 1000)
    : new Date();
  const at = Number.isNaN(sentAt.getTime()) ? new Date() : sentAt;
  const waId = message.from.replace(/\D/g, "").slice(0, 20);

  return db.transaction(async (tx) => {
    const [conversation] = await tx
      .insert(whatsappConversations)
      .values({
        id: randomUUID(),
        channelId: channel.id,
        storeId: channel.storeId,
        waId,
        customerName: customerName?.slice(0, 120) ?? null,
        lastCustomerMessageAt: at,
        lastMessageAt: at,
      })
      .onConflictDoUpdate({
        target: [whatsappConversations.channelId, whatsappConversations.waId],
        set: {
          customerName: customerName
            ? customerName.slice(0, 120)
            : sql`${whatsappConversations.customerName}`,
          lastCustomerMessageAt: sql`greatest(${whatsappConversations.lastCustomerMessageAt}, ${at.toISOString()}::timestamptz)`,
          lastMessageAt: sql`greatest(${whatsappConversations.lastMessageAt}, ${at.toISOString()}::timestamptz)`,
        },
      })
      .returning();
    if (!conversation) return null;

    const [row] = await tx
      .insert(whatsappMessages)
      .values({
        conversationId: conversation.id,
        author: "customer",
        kind: message.type.slice(0, 20),
        body: incomingText(message),
        waMessageId: message.id.slice(0, 200),
        status: "received",
        createdAt: at,
      })
      .onConflictDoNothing({ target: whatsappMessages.waMessageId })
      .returning({ id: whatsappMessages.id });
    if (!row) return null; // A retried delivery: already stored.
    return {
      conversationId: conversation.id,
      messageId: row.id,
      answerable: message.type !== "reaction",
    };
  });
}

// ---------------------------------------------------------------------------
// The assistant's answer
// ---------------------------------------------------------------------------

/** How long to wait for more messages before answering, so a burst gets one reply. */
export const answerDelayMs = 2500;

async function addMessage(values: {
  conversationId: string;
  author: MessageAuthor;
  body: string;
  status: "sent" | "failed" | "received";
  waMessageId?: string | null;
}): Promise<MessageRow> {
  const now = new Date();
  const [row] = await db
    .insert(whatsappMessages)
    .values({
      conversationId: values.conversationId,
      author: values.author,
      kind: "text",
      body: values.body,
      waMessageId: values.waMessageId ?? null,
      status: values.status,
      createdAt: now,
    })
    .returning();
  await db
    .update(whatsappConversations)
    .set({ lastMessageAt: now })
    .where(eq(whatsappConversations.id, values.conversationId));
  if (!row) throw new Error("The message was not saved.");
  return row;
}

/** Sends a text to the conversation's customer and records it. */
async function sendToCustomer(
  conversation: ConversationRow,
  channel: ChannelRow,
  author: "bot" | "owner",
  text: string,
): Promise<MessageRow> {
  const result = await sendWhatsAppText(
    channel.phoneNumberId,
    conversation.waId,
    text,
  );
  return addMessage({
    conversationId: conversation.id,
    author,
    body: text,
    status: result.sent ? "sent" : "failed",
    waMessageId: result.sent ? result.messageId : null,
  });
}

/** The newest customer message of a conversation, by id. */
async function latestMessageId(conversationId: string): Promise<number | null> {
  const [row] = await db
    .select({ id: whatsappMessages.id })
    .from(whatsappMessages)
    .where(eq(whatsappMessages.conversationId, conversationId))
    .orderBy(desc(whatsappMessages.id))
    .limit(1);
  return row?.id ?? null;
}

function storeUrl(slug: string): string {
  return `${env.WEB_ORIGIN.replace(/\/$/, "")}/stores/${slug}`;
}

function productUrl(id: string): string {
  return `${env.WEB_ORIGIN.replace(/\/$/, "")}/products/${id}`;
}

/** What `buscar_productos` returns: public products with their options. */
export async function searchForAssistant(storeId: string, query: string) {
  const result = await searchStoreProducts({
    q: query.slice(0, 100),
    storeId,
    sort: "relevance",
    page: 1,
    pageSize: 8,
  });
  const ids = result.hits.map((hit) => hit.id);
  const [details, variants] =
    ids.length === 0
      ? [[], []]
      : await Promise.all([
          db
            .select({ id: products.id, description: products.description })
            .from(products)
            .where(inArray(products.id, ids)),
          db
            .select({
              id: productVariants.id,
              productId: productVariants.productId,
              name: productVariants.name,
              price: productVariants.price,
              stock: productVariants.stock,
            })
            .from(productVariants)
            .where(inArray(productVariants.productId, ids))
            .orderBy(asc(productVariants.position)),
        ]);
  const descriptionOf = new Map(
    details.map((row) => [row.id, row.description]),
  );
  return {
    total: result.total,
    productos: result.hits.map((hit) => {
      const description = descriptionOf.get(hit.id);
      const options = variants.filter((row) => row.productId === hit.id);
      return {
        id: hit.id,
        nombre: hit.name,
        categoria: hit.categoryName,
        descripcion: description ? description.slice(0, 400) : null,
        precio: hit.price,
        moneda: hit.currency,
        agotado: hit.soldOut,
        opciones: options.map((option) => ({
          id: option.id,
          nombre: option.name,
          precio: option.price ?? hit.price,
          agotado: option.stock !== null && option.stock <= 0,
        })),
        enlace: productUrl(hit.id),
      };
    }),
  };
}

/** `crear_pedido`: places the order, or says what is wrong in Spanish. */
async function createOrderForAssistant(
  conversation: ConversationRow,
  request: AssistantOrderRequest,
  idempotencyKey: string,
) {
  const parsed = createOrderSchema.safeParse({
    storeId: conversation.storeId,
    items: request.items,
    fulfillment: request.fulfillment,
    paymentMethod: request.paymentMethod ?? undefined,
    deliveryAddress: request.deliveryAddress ?? undefined,
    contactName: request.contactName.trim() || undefined,
    contactPhone: `+${conversation.waId}`,
    notes: request.notes ?? undefined,
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; "),
    };
  }
  try {
    const { order, created } = await placeWhatsAppOrder(
      conversation,
      parsed.data,
      idempotencyKey,
    );
    const number = shortOrderNumber(order.id);
    if (created) {
      await addMessage({
        conversationId: conversation.id,
        author: "system",
        body: `Pedido #${number} creado: ${order.items.map((item) => `${item.quantity} × ${item.name}`).join(", ")}. Subtotal ${order.currency} ${order.subtotal.toFixed(2)}.`,
        status: "received",
      });
    }
    return {
      ok: true,
      numero_pedido: number,
      productos: order.items.map((item) => ({
        nombre: item.name,
        cantidad: item.quantity,
        total: item.lineTotal,
      })),
      moneda: order.currency,
      subtotal: order.subtotal,
      costo_entrega: order.deliveryFee,
      total: order.total,
      estado: "pendiente: la tienda lo revisa y confirma el total final",
    };
  } catch (error) {
    if (error instanceof ApiError) {
      return {
        ok: false,
        codigo: error.code,
        error: error.message,
        detalles: error.details ?? null,
      };
    }
    throw error;
  }
}

/** Hands the chat to the owner: no more automatic answers, and a bell notice. */
export async function handOffConversation(
  conversation: ConversationRow,
  reason: string,
): Promise<void> {
  await db
    .update(whatsappConversations)
    .set({ mode: "human", handoffReason: reason || null })
    .where(eq(whatsappConversations.id, conversation.id));
  await addMessage({
    conversationId: conversation.id,
    author: "system",
    body: `El asistente pasó el chat a la tienda${reason ? `: ${reason}` : "."}`,
    status: "received",
  });
  const [store] = await db
    .select({ name: stores.name, ownerUserId: stores.ownerUserId })
    .from(stores)
    .where(eq(stores.id, conversation.storeId))
    .limit(1);
  if (store?.ownerUserId) {
    await db.insert(notifications).values({
      userId: store.ownerUserId,
      type: "whatsapp_handoff",
      storeId: conversation.storeId,
      data: {
        conversationId: conversation.id,
        customerName: conversation.customerName,
        waId: conversation.waId,
        reason,
        storeName: store.name,
      },
    });
  }
}

/**
 * Answers a customer message with the assistant, if it should: the chat is
 * in bot mode, the store has the WhatsApp module and its assistant on, and
 * no newer message arrived (that one's run answers the whole burst). Logs
 * and swallows failures: the message stays in the inbox for the owner.
 */
export async function answerCustomerMessage(
  message: NewCustomerMessage,
  options: { delayMs?: number; client?: AssistantClient } = {},
): Promise<void> {
  try {
    const delay = options.delayMs ?? answerDelayMs;
    if (delay > 0) await new Promise((done) => setTimeout(done, delay));
    if ((await latestMessageId(message.conversationId)) !== message.messageId) {
      return;
    }

    const [found] = await db
      .select({
        conversation: whatsappConversations,
        channel: whatsappChannels,
        store: stores,
      })
      .from(whatsappConversations)
      .innerJoin(
        whatsappChannels,
        eq(whatsappChannels.id, whatsappConversations.channelId),
      )
      .innerJoin(stores, eq(stores.id, whatsappConversations.storeId))
      .where(eq(whatsappConversations.id, message.conversationId))
      .limit(1);
    if (!found) return;
    const { conversation, channel, store } = found;
    if (
      conversation.mode !== "bot" ||
      !channel.botEnabled ||
      store.status !== "ACTIVE" ||
      store.deletedAt !== null ||
      !(await isFeatureEnabled("whatsapp", store.id))
    ) {
      return;
    }

    const history = await db
      .select({
        author: whatsappMessages.author,
        kind: whatsappMessages.kind,
        body: whatsappMessages.body,
      })
      .from(whatsappMessages)
      .where(eq(whatsappMessages.conversationId, conversation.id))
      .orderBy(desc(whatsappMessages.id))
      .limit(historyLimit);
    history.reverse();

    const assistantStore: AssistantStore = {
      name: store.name,
      description: store.description,
      address: store.address,
      city: store.city,
      phone: store.phone,
      openingHours: store.openingHours,
      currency: store.currency,
      acceptsCash: store.acceptsCash,
      acceptsTransfer: store.acceptsTransfer,
      transferBanks: store.transferBanks,
      deliveryFee: store.deliveryFee,
      url: storeUrl(store.slug),
    };
    const result = await runAssistant({
      client: options.client ?? createAnthropicClient(env),
      model: env.WHATSAPP_ASSISTANT_MODEL,
      store: assistantStore,
      ownerInstructions: channel.instructions,
      history,
      tools: {
        searchProducts: (query) => searchForAssistant(store.id, query),
        createOrder: (request) =>
          createOrderForAssistant(
            conversation,
            request,
            `whatsapp-${conversation.id}-${message.messageId}`,
          ),
        handOff: (reason) => handOffConversation(conversation, reason),
      },
    });

    if (!result.reply) return;
    // A message that came in while the model was thinking gets its own run,
    // which sees everything; only the owner's typing stops this reply.
    const [current] = await db
      .select({ mode: whatsappConversations.mode })
      .from(whatsappConversations)
      .where(eq(whatsappConversations.id, conversation.id))
      .limit(1);
    const ownerWrote = await db
      .select({ id: whatsappMessages.id })
      .from(whatsappMessages)
      .where(
        and(
          eq(whatsappMessages.conversationId, conversation.id),
          eq(whatsappMessages.author, "owner"),
          gt(whatsappMessages.id, message.messageId),
        ),
      )
      .limit(1);
    if (
      ownerWrote.length > 0 ||
      (current?.mode === "human" && !result.handedOff)
    ) {
      return;
    }
    await sendToCustomer(conversation, channel, "bot", result.reply);
  } catch (error) {
    console.error(
      `WhatsApp assistant failed for conversation ${message.conversationId}: ${error instanceof Error ? error.message : "error"}`,
    );
  }
}

// ---------------------------------------------------------------------------
// Order updates to WhatsApp buyers
// ---------------------------------------------------------------------------

/**
 * Tells a WhatsApp buyer that the store moved their order, inside the 24
 * hour window (outside it a template would be needed, which isn't built).
 */
export async function tellBuyerAboutOrder(orderId: string): Promise<void> {
  try {
    const [found] = await db
      .select({
        order: orders,
        conversation: whatsappConversations,
        channel: whatsappChannels,
        storeName: stores.name,
      })
      .from(orders)
      .innerJoin(
        whatsappConversations,
        eq(whatsappConversations.id, orders.whatsappConversationId),
      )
      .innerJoin(
        whatsappChannels,
        eq(whatsappChannels.id, whatsappConversations.channelId),
      )
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .where(eq(orders.id, orderId))
      .limit(1);
    if (!found) return;
    const { order, conversation, channel, storeName } = found;
    if (!insideServiceWindow(conversation.lastCustomerMessageAt)) return;

    const number = shortOrderNumber(order.id);
    const total = `${order.currency === "USD" ? "US$" : "C$"}${order.total.toFixed(2)}`;
    const text = {
      accepted: `✅ ${storeName} aceptó tu pedido #${number}. Total final: ${total}.`,
      ready:
        order.fulfillment === "delivery"
          ? `🛵 Tu pedido #${number} de ${storeName} está listo y va en camino.`
          : `🛍️ Tu pedido #${number} está listo para retirar en ${storeName}.`,
      completed: `🙌 Tu pedido #${number} fue entregado. ¡Gracias por comprar en ${storeName}!`,
      rejected: `Lo sentimos, ${storeName} no pudo aceptar tu pedido #${number}. Escribinos si querés ver otras opciones.`,
    }[order.status as "accepted" | "ready" | "completed" | "rejected"];
    if (!text) return;
    await sendToCustomer(conversation, channel, "bot", text);
  } catch (error) {
    console.error(
      `WhatsApp order update failed for order ${orderId}: ${error instanceof Error ? error.message : "error"}`,
    );
  }
}

// ---------------------------------------------------------------------------
// Owner dashboard
// ---------------------------------------------------------------------------

async function managedStore(actor: AuthUser, storeId: string) {
  const [store] = await db
    .select({ id: stores.id, ownerUserId: stores.ownerUserId })
    .from(stores)
    .where(and(eq(stores.id, storeId), isNull(stores.deletedAt)))
    .limit(1);
  if (!store || !canManageStore(actor, store.ownerUserId ?? "")) {
    throw new ApiError(404, "NOT_FOUND", "Store not found.");
  }
  await requireFeature(actor, "whatsapp", store.id);
  return store;
}

function toChannelResponse(channel: ChannelRow | null): ChannelResponse {
  return {
    connected: channel !== null,
    phoneNumberId: channel?.phoneNumberId ?? null,
    displayPhone: channel?.displayPhone ?? null,
    botEnabled: channel?.botEnabled ?? false,
    instructions: channel?.instructions ?? null,
    webhookReady: Boolean(
      env.WHATSAPP_APP_SECRET && env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
    ),
    sendingReady: Boolean(env.WHATSAPP_ACCESS_TOKEN),
    assistantReady: Boolean(env.ANTHROPIC_API_KEY),
  };
}

async function channelOf(storeId: string): Promise<ChannelRow | null> {
  const [channel] = await db
    .select()
    .from(whatsappChannels)
    .where(eq(whatsappChannels.storeId, storeId))
    .limit(1);
  return channel ?? null;
}

export async function getChannel(
  actor: AuthUser,
  storeId: string,
): Promise<ChannelResponse> {
  await managedStore(actor, storeId);
  return toChannelResponse(await channelOf(storeId));
}

/**
 * Turns the assistant on or off and saves the owner's instructions. Only
 * admins link a number (`phoneNumberId`), since numbers are Chatel's for now.
 */
export async function updateChannel(
  actor: AuthUser,
  storeId: string,
  input: UpdateChannelInput,
): Promise<ChannelResponse> {
  await managedStore(actor, storeId);
  const existing = await channelOf(storeId);
  if (input.phoneNumberId !== undefined && !isAdminRole(actor.role)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Solo un administrador puede conectar un número.",
    );
  }
  if (!existing && !input.phoneNumberId) {
    throw new ApiError(
      409,
      "WHATSAPP_NOT_CONNECTED",
      "Esta tienda todavía no tiene un número de WhatsApp conectado.",
    );
  }
  try {
    if (!existing) {
      const [created] = await db
        .insert(whatsappChannels)
        .values({
          id: randomUUID(),
          storeId,
          phoneNumberId: input.phoneNumberId as string,
          botEnabled: input.botEnabled ?? false,
          instructions: input.instructions ?? null,
        })
        .returning();
      return toChannelResponse(created ?? null);
    }
    const [updated] = await db
      .update(whatsappChannels)
      .set({
        ...(input.phoneNumberId ? { phoneNumberId: input.phoneNumberId } : {}),
        ...(input.botEnabled !== undefined
          ? { botEnabled: input.botEnabled }
          : {}),
        ...(input.instructions !== undefined
          ? { instructions: input.instructions }
          : {}),
      })
      .where(eq(whatsappChannels.id, existing.id))
      .returning();
    return toChannelResponse(updated ?? null);
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      (error as { code?: string }).code === "23505"
    ) {
      throw new ApiError(
        409,
        "WHATSAPP_NUMBER_TAKEN",
        "Ese número ya está conectado a otra tienda.",
      );
    }
    throw error;
  }
}

/** Unlinks the number; its chats are deleted with it. Admins only. */
export async function deleteChannel(
  actor: AuthUser,
  storeId: string,
): Promise<void> {
  await managedStore(actor, storeId);
  if (!isAdminRole(actor.role)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Solo un administrador puede desconectar el número.",
    );
  }
  await db
    .delete(whatsappChannels)
    .where(eq(whatsappChannels.storeId, storeId));
}

function toMessageResponse(row: MessageRow): MessageResponse {
  return {
    id: row.id,
    author: row.author,
    kind: row.kind,
    body: row.body,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  };
}

function toSummary(
  row: ConversationRow,
  last: MessageRow | undefined,
  unread: number,
): ConversationSummaryResponse {
  return {
    id: row.id,
    waId: row.waId,
    customerName: row.customerName,
    mode: row.mode,
    handoffReason: row.handoffReason,
    windowOpen: insideServiceWindow(row.lastCustomerMessageAt),
    lastCustomerMessageAt: row.lastCustomerMessageAt?.toISOString() ?? null,
    lastMessageAt: row.lastMessageAt.toISOString(),
    lastMessage: last ? toMessageResponse(last) : null,
    unread,
  };
}

export async function listConversations(
  actor: AuthUser,
  storeId: string,
  query: ListConversationsQuery,
): Promise<Page<ConversationSummaryResponse>> {
  await managedStore(actor, storeId);
  const where = and(
    eq(whatsappConversations.storeId, storeId),
    query.mode ? eq(whatsappConversations.mode, query.mode) : undefined,
  );
  const [rows, [totals]] = await Promise.all([
    db
      .select()
      .from(whatsappConversations)
      .where(where)
      .orderBy(desc(whatsappConversations.lastMessageAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    db.select({ total: count() }).from(whatsappConversations).where(where),
  ]);
  if (rows.length === 0) {
    return {
      items: [],
      page: query.page,
      pageSize: query.pageSize,
      total: totals?.total ?? 0,
    };
  }
  const ids = rows.map((row) => row.id);
  const [lastRows, unreadRows] = await Promise.all([
    db
      .selectDistinctOn([whatsappMessages.conversationId])
      .from(whatsappMessages)
      .where(inArray(whatsappMessages.conversationId, ids))
      .orderBy(whatsappMessages.conversationId, desc(whatsappMessages.id)),
    db
      .select({
        conversationId: whatsappMessages.conversationId,
        unread: count(),
      })
      .from(whatsappMessages)
      .innerJoin(
        whatsappConversations,
        eq(whatsappConversations.id, whatsappMessages.conversationId),
      )
      .where(
        and(
          inArray(whatsappMessages.conversationId, ids),
          eq(whatsappMessages.author, "customer"),
          sql`(${whatsappConversations.ownerSeenAt} is null or ${whatsappMessages.createdAt} > ${whatsappConversations.ownerSeenAt})`,
        ),
      )
      .groupBy(whatsappMessages.conversationId),
  ]);
  const lastOf = new Map(lastRows.map((row) => [row.conversationId, row]));
  const unreadOf = new Map(
    unreadRows.map((row) => [row.conversationId, row.unread]),
  );
  return {
    items: rows.map((row) =>
      toSummary(row, lastOf.get(row.id), unreadOf.get(row.id) ?? 0),
    ),
    page: query.page,
    pageSize: query.pageSize,
    total: totals?.total ?? 0,
  };
}

async function managedConversation(actor: AuthUser, conversationId: string) {
  const [found] = await db
    .select({
      conversation: whatsappConversations,
      channel: whatsappChannels,
      ownerUserId: stores.ownerUserId,
    })
    .from(whatsappConversations)
    .innerJoin(
      whatsappChannels,
      eq(whatsappChannels.id, whatsappConversations.channelId),
    )
    .innerJoin(stores, eq(stores.id, whatsappConversations.storeId))
    .where(eq(whatsappConversations.id, conversationId))
    .limit(1);
  if (!found || !canManageStore(actor, found.ownerUserId ?? "")) {
    throw new ApiError(404, "NOT_FOUND", "Conversation not found.");
  }
  await requireFeature(actor, "whatsapp", found.conversation.storeId);
  return found;
}

/** Messages to show at once; older ones aren't paged yet. */
const detailMessages = 200;

/** A conversation with its latest messages; marks it seen by the owner. */
export async function getConversation(
  actor: AuthUser,
  conversationId: string,
): Promise<ConversationDetailResponse> {
  const { conversation } = await managedConversation(actor, conversationId);
  const messages = await db
    .select()
    .from(whatsappMessages)
    .where(eq(whatsappMessages.conversationId, conversation.id))
    .orderBy(desc(whatsappMessages.id))
    .limit(detailMessages);
  messages.reverse();
  // An admin looking doesn't mark it read for the owner.
  if (!isAdminRole(actor.role)) {
    await db
      .update(whatsappConversations)
      .set({ ownerSeenAt: new Date() })
      .where(eq(whatsappConversations.id, conversation.id));
  }
  const orderRows = await db
    .select({
      id: orders.id,
      status: orders.status,
      total: orders.total,
      currency: orders.currency,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .where(eq(orders.whatsappConversationId, conversation.id))
    .orderBy(desc(orders.createdAt))
    .limit(20);
  return {
    ...toSummary(conversation, messages.at(-1), 0),
    messages: messages.map(toMessageResponse),
    orders: orderRows.map((row) => ({
      id: row.id,
      number: shortOrderNumber(row.id),
      status: row.status,
      total: row.total,
      currency: row.currency,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}

/**
 * The owner writes to the customer. The assistant stops answering this
 * chat (human mode) until the owner gives it back.
 */
export async function sendOwnerMessage(
  actor: AuthUser,
  conversationId: string,
  text: string,
): Promise<MessageResponse> {
  const { conversation, channel } = await managedConversation(
    actor,
    conversationId,
  );
  if (!insideServiceWindow(conversation.lastCustomerMessageAt)) {
    throw new ApiError(
      409,
      "WHATSAPP_WINDOW_CLOSED",
      "Pasaron más de 24 horas desde el último mensaje del cliente. WhatsApp solo deja escribirle con una plantilla aprobada.",
    );
  }
  if (conversation.mode !== "human") {
    await db
      .update(whatsappConversations)
      .set({ mode: "human", handoffReason: null })
      .where(eq(whatsappConversations.id, conversation.id));
  }
  const row = await sendToCustomer(conversation, channel, "owner", text);
  if (row.status === "failed") {
    throw new ApiError(
      502,
      "WHATSAPP_SEND_FAILED",
      "WhatsApp no aceptó el mensaje. Intentá de nuevo en un momento.",
    );
  }
  return toMessageResponse(row);
}

/** Gives the chat back to the assistant, or takes it from it. */
export async function setConversationMode(
  actor: AuthUser,
  conversationId: string,
  mode: ConversationMode,
): Promise<ConversationSummaryResponse> {
  const { conversation } = await managedConversation(actor, conversationId);
  const [updated] = await db
    .update(whatsappConversations)
    .set({ mode, ...(mode === "bot" ? { handoffReason: null } : {}) })
    .where(eq(whatsappConversations.id, conversation.id))
    .returning();
  if (!updated) {
    throw new ApiError(404, "NOT_FOUND", "Conversation not found.");
  }
  if (mode !== conversation.mode) {
    await addMessage({
      conversationId: conversation.id,
      author: "system",
      body:
        mode === "bot"
          ? "La tienda le devolvió el chat al asistente."
          : "La tienda tomó el chat.",
      status: "received",
    });
  }
  return toSummary(updated, undefined, 0);
}
