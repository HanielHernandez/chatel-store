import { z } from "zod";
import type { OrderStatus } from "../../db/schema/orders.js";
import {
  type ConversationMode,
  conversationModes,
  type MessageAuthor,
  type MessageStatus,
} from "../../db/schema/whatsapp.js";

/**
 * The parts of Meta's webhook payload the API reads. Everything else is
 * allowed and ignored, since Meta adds fields over time.
 */
const incomingMessageSchema = z.looseObject({
  from: z.string().min(1).max(30),
  id: z.string().min(1),
  timestamp: z.string().optional(),
  type: z.string().min(1),
  text: z.looseObject({ body: z.string() }).optional(),
  image: z.looseObject({ caption: z.string().optional() }).optional(),
  video: z.looseObject({ caption: z.string().optional() }).optional(),
  document: z.looseObject({ caption: z.string().optional() }).optional(),
  button: z.looseObject({ text: z.string().optional() }).optional(),
  interactive: z
    .looseObject({
      button_reply: z.looseObject({ title: z.string() }).optional(),
      list_reply: z.looseObject({ title: z.string() }).optional(),
    })
    .optional(),
  location: z
    .looseObject({
      latitude: z.number(),
      longitude: z.number(),
      name: z.string().optional(),
      address: z.string().optional(),
    })
    .optional(),
  reaction: z.looseObject({ emoji: z.string().optional() }).optional(),
});

export type IncomingMessage = z.infer<typeof incomingMessageSchema>;

export const webhookPayloadSchema = z.looseObject({
  object: z.string().optional(),
  entry: z
    .array(
      z.looseObject({
        changes: z
          .array(
            z.looseObject({
              field: z.string().optional(),
              value: z
                .looseObject({
                  metadata: z
                    .looseObject({
                      phone_number_id: z.string(),
                      display_phone_number: z.string().optional(),
                    })
                    .optional(),
                  contacts: z
                    .array(
                      z.looseObject({
                        wa_id: z.string(),
                        profile: z
                          .looseObject({ name: z.string().optional() })
                          .optional(),
                      }),
                    )
                    .optional(),
                  messages: z.array(incomingMessageSchema).optional(),
                })
                .optional(),
            }),
          )
          .optional(),
      }),
    )
    .optional(),
});

export type WebhookPayload = z.infer<typeof webhookPayloadSchema>;

/** Meta's verification request when the webhook URL is saved. */
export const webhookVerifyQuerySchema = z.object({
  "hub.mode": z.string().optional(),
  "hub.verify_token": z.string().optional(),
  "hub.challenge": z.string().optional(),
});

export const storeIdParamSchema = z.object({ storeId: z.uuid() });

export const updateChannelSchema = z
  .object({
    /** Meta's "Phone number ID" (digits). Admins only. */
    phoneNumberId: z
      .string()
      .trim()
      .regex(/^\d{5,40}$/, { error: "El Phone number ID son solo dígitos." })
      .optional(),
    botEnabled: z.boolean().optional(),
    instructions: z
      .string()
      .trim()
      .max(4000)
      .transform((value) => value || null)
      .nullable()
      .optional(),
  })
  .refine((input) => Object.keys(input).length > 0, {
    error: "Nothing to change.",
  });

export type UpdateChannelInput = z.infer<typeof updateChannelSchema>;

export const listConversationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  mode: z.enum(conversationModes).optional(),
});

export type ListConversationsQuery = z.infer<
  typeof listConversationsQuerySchema
>;

export const sendMessageSchema = z.object({
  text: z.string().trim().min(1).max(4000),
});

export const setModeSchema = z.object({
  mode: z.enum(conversationModes),
});

export type ChannelResponse = {
  /** Whether a WhatsApp number is linked to the store. */
  connected: boolean;
  phoneNumberId: string | null;
  displayPhone: string | null;
  botEnabled: boolean;
  instructions: string | null;
  /** The server can receive messages (app secret and verify token set). */
  webhookReady: boolean;
  /** The server can send messages (access token set). */
  sendingReady: boolean;
  /** The server can run the assistant (Anthropic key set). */
  assistantReady: boolean;
};

export type MessageResponse = {
  id: number;
  author: MessageAuthor;
  kind: string;
  body: string | null;
  status: MessageStatus;
  createdAt: string;
};

export type ConversationSummaryResponse = {
  id: string;
  /** The customer's number, digits only, with the country code. */
  waId: string;
  customerName: string | null;
  mode: ConversationMode;
  handoffReason: string | null;
  /** Free-form replies are possible (less than 24 h since the customer wrote). */
  windowOpen: boolean;
  lastCustomerMessageAt: string | null;
  lastMessageAt: string;
  lastMessage: MessageResponse | null;
  /** Customer messages the owner hasn't opened. */
  unread: number;
};

export type ConversationDetailResponse = ConversationSummaryResponse & {
  /** Oldest first; the latest 200. */
  messages: MessageResponse[];
  orders: {
    id: string;
    number: string;
    status: OrderStatus;
    total: number;
    currency: string;
    createdAt: string;
  }[];
};
