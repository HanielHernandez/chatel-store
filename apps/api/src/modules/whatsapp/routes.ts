import { Hono } from "hono";
import { authenticate } from "../../auth/session.js";
import { env } from "../../config/env.js";
import { runInBackgroundWithDatabase } from "../../http/background.js";
import { idParamSchema } from "../../http/list-query.js";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import { validWebhookSignature } from "../../services/whatsapp/messages.js";
import {
  listConversationsQuerySchema,
  sendMessageSchema,
  setModeSchema,
  storeIdParamSchema,
  updateChannelSchema,
  webhookPayloadSchema,
  webhookVerifyQuerySchema,
} from "./schemas.js";
import {
  answerCustomerMessage,
  deleteChannel,
  getChannel,
  getConversation,
  listConversations,
  receiveWebhook,
  sendOwnerMessage,
  setConversationMode,
  updateChannel,
} from "./service.js";

/**
 * Meta's WhatsApp webhook, outside `/api` (no CORS, no session). Set its
 * URL to `https://<api>/webhooks/whatsapp` in the Meta app, with the verify
 * token `WHATSAPP_WEBHOOK_VERIFY_TOKEN`, and subscribe to `messages`.
 */
export const whatsappWebhookRoutes = new Hono();

whatsappWebhookRoutes.get(
  "/",
  validate("query", webhookVerifyQuerySchema),
  (c) => {
    const query = c.req.valid("query");
    if (
      env.WHATSAPP_WEBHOOK_VERIFY_TOKEN &&
      query["hub.mode"] === "subscribe" &&
      query["hub.verify_token"] === env.WHATSAPP_WEBHOOK_VERIFY_TOKEN
    ) {
      return c.text(query["hub.challenge"] ?? "", 200);
    }
    return c.text("Forbidden", 403);
  },
);

whatsappWebhookRoutes.post("/", async (c) => {
  if (!env.WHATSAPP_APP_SECRET) {
    console.warn("WhatsApp webhook ignored: WHATSAPP_APP_SECRET is not set.");
    return c.text("Not configured", 503);
  }
  const raw = await c.req.text();
  if (
    !validWebhookSignature(
      raw,
      c.req.header("x-hub-signature-256"),
      env.WHATSAPP_APP_SECRET,
    )
  ) {
    return c.text("Invalid signature", 401);
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return c.text("Invalid JSON", 400);
  }
  const parsed = webhookPayloadSchema.safeParse(json);
  if (!parsed.success) {
    // Answer 200 anyway: Meta would retry a payload we can never read.
    console.warn("WhatsApp webhook payload not understood.");
    return c.text("OK", 200);
  }
  // Messages are saved before answering 200, so a retry finds them; the
  // assistant replies after the response.
  const fresh = await receiveWebhook(parsed.data);
  for (const message of fresh) {
    if (message.answerable) {
      runInBackgroundWithDatabase(c, answerCustomerMessage(message));
    }
  }
  return c.text("OK", 200);
});

/** The owner's WhatsApp inbox and assistant settings. */
export const whatsappRoutes = new Hono();

whatsappRoutes.get(
  "/stores/:storeId/channel",
  authenticate,
  validate("param", storeIdParamSchema),
  async (c) =>
    ok(c, await getChannel(c.get("actor"), c.req.valid("param").storeId)),
);

whatsappRoutes.put(
  "/stores/:storeId/channel",
  authenticate,
  validate("param", storeIdParamSchema),
  validate("json", updateChannelSchema),
  async (c) =>
    ok(
      c,
      await updateChannel(
        c.get("actor"),
        c.req.valid("param").storeId,
        c.req.valid("json"),
      ),
    ),
);

whatsappRoutes.delete(
  "/stores/:storeId/channel",
  authenticate,
  validate("param", storeIdParamSchema),
  async (c) => {
    await deleteChannel(c.get("actor"), c.req.valid("param").storeId);
    return ok(c, { deleted: true });
  },
);

whatsappRoutes.get(
  "/stores/:storeId/conversations",
  authenticate,
  validate("param", storeIdParamSchema),
  validate("query", listConversationsQuerySchema),
  async (c) =>
    ok(
      c,
      await listConversations(
        c.get("actor"),
        c.req.valid("param").storeId,
        c.req.valid("query"),
      ),
    ),
);

whatsappRoutes.get(
  "/conversations/:id",
  authenticate,
  validate("param", idParamSchema),
  async (c) =>
    ok(c, await getConversation(c.get("actor"), c.req.valid("param").id)),
);

whatsappRoutes.post(
  "/conversations/:id/messages",
  authenticate,
  validate("param", idParamSchema),
  validate("json", sendMessageSchema),
  async (c) =>
    ok(
      c,
      await sendOwnerMessage(
        c.get("actor"),
        c.req.valid("param").id,
        c.req.valid("json").text,
      ),
      201,
    ),
);

whatsappRoutes.patch(
  "/conversations/:id",
  authenticate,
  validate("param", idParamSchema),
  validate("json", setModeSchema),
  async (c) =>
    ok(
      c,
      await setConversationMode(
        c.get("actor"),
        c.req.valid("param").id,
        c.req.valid("json").mode,
      ),
    ),
);
