import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { stores } from "./catalog.js";

/**
 * A WhatsApp Business number connected to one store: the messages Meta
 * sends to it (webhook) belong to that store, and the sales assistant
 * answers them when `botEnabled` is on.
 *
 * For now an admin links Chatel's own numbers by their Meta "Phone number
 * ID", and every number is sent through `WHATSAPP_ACCESS_TOKEN`. When
 * stores connect their own numbers (Embedded Signup), each channel will
 * carry its own token.
 */
export const whatsappChannels = pgTable("whatsapp_channel", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .unique()
    .references(() => stores.id, { onDelete: "cascade" }),
  /** Meta's id of the number, as in the webhook's `metadata.phone_number_id`. */
  phoneNumberId: varchar("phone_number_id", { length: 40 }).notNull().unique(),
  /** The number as people see it, from the webhook; for the dashboard. */
  displayPhone: varchar("display_phone", { length: 30 }),
  /** Whether the assistant answers. Off: messages are only kept. */
  botEnabled: boolean("bot_enabled").notNull().default(false),
  /** The owner's own notes for the assistant (tone, policies, FAQs). */
  instructions: text("instructions"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const conversationModes = ["bot", "human"] as const;

export type ConversationMode = (typeof conversationModes)[number];

/**
 * One customer's chat with a store's number. In `bot` mode the assistant
 * answers; in `human` mode (the assistant handed it over, or the owner took
 * it) only the owner does, until they give it back.
 */
export const whatsappConversations = pgTable(
  "whatsapp_conversation",
  {
    id: text("id").primaryKey(),
    channelId: text("channel_id")
      .notNull()
      .references(() => whatsappChannels.id, { onDelete: "cascade" }),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    /** The customer's WhatsApp id: their number, digits only. */
    waId: varchar("wa_id", { length: 20 }).notNull(),
    /** Their WhatsApp profile name, when Meta sends it. */
    customerName: varchar("customer_name", { length: 120 }),
    mode: varchar("mode", { length: 10 })
      .$type<ConversationMode>()
      .notNull()
      .default("bot"),
    /** Why the assistant handed it over, shown to the owner. */
    handoffReason: text("handoff_reason"),
    /**
     * The customer's last message. Free-form replies are only allowed for
     * 24 hours after it (WhatsApp's customer service window).
     */
    lastCustomerMessageAt: timestamp("last_customer_message_at", {
      withTimezone: true,
    }),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    /** When the owner last opened it; newer customer messages are unread. */
    ownerSeenAt: timestamp("owner_seen_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("whatsapp_conversation_channel_wa_idx").on(
      table.channelId,
      table.waId,
    ),
    index("whatsapp_conversation_store_last_idx").on(
      table.storeId,
      table.lastMessageAt,
    ),
    check(
      "whatsapp_conversation_mode_check",
      sql`${table.mode} in ('bot', 'human')`,
    ),
  ],
);

export const messageAuthors = ["customer", "bot", "owner", "system"] as const;

export type MessageAuthor = (typeof messageAuthors)[number];

export const messageStatuses = ["received", "sent", "failed"] as const;

export type MessageStatus = (typeof messageStatuses)[number];

/**
 * A message of a conversation. `customer` messages came in; `bot` and
 * `owner` ones went out; `system` ones are notes for the owner and the
 * assistant (an order was created, the chat was handed over) that were
 * never sent.
 */
export const whatsappMessages = pgTable(
  "whatsapp_message",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => whatsappConversations.id, { onDelete: "cascade" }),
    author: varchar("author", { length: 10 }).$type<MessageAuthor>().notNull(),
    /** Meta's message type: text, image, audio, interactive… */
    kind: varchar("kind", { length: 20 }).notNull().default("text"),
    /** The text (or caption). Null for media without one. */
    body: text("body"),
    /** Meta's message id ("wamid…"): a retried webhook is stored once. */
    waMessageId: varchar("wa_message_id", { length: 200 }).unique(),
    status: varchar("status", { length: 10 }).$type<MessageStatus>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("whatsapp_message_conversation_idx").on(
      table.conversationId,
      table.id,
    ),
    check(
      "whatsapp_message_author_check",
      sql`${table.author} in ('customer', 'bot', 'owner', 'system')`,
    ),
    check(
      "whatsapp_message_status_check",
      sql`${table.status} in ('received', 'sent', 'failed')`,
    ),
  ],
);
