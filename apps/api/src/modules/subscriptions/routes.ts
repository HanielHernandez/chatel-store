import { Hono } from "hono";
import { authenticate } from "../../auth/session.js";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import {
  listSubscriptionsQuerySchema,
  ownerParamSchema,
  registerPaymentSchema,
} from "./schemas.js";
import { getPayments, listSubscriptions, registerPayment } from "./service.js";

export const subscriptionRoutes = new Hono();

// Admins only: store owners with their plan and when it ends.
subscriptionRoutes.get(
  "/",
  authenticate,
  validate("query", listSubscriptionsQuerySchema),
  async (c) => {
    return ok(c, await listSubscriptions(c.get("actor"), c.req.valid("query")));
  },
);

subscriptionRoutes.get(
  "/:userId/payments",
  authenticate,
  validate("param", ownerParamSchema),
  async (c) => {
    return ok(c, {
      items: await getPayments(c.get("actor"), c.req.valid("param").userId),
    });
  },
);

// Registers a bank transfer and extends the owner's plan.
subscriptionRoutes.post(
  "/:userId/payments",
  authenticate,
  validate("param", ownerParamSchema),
  validate("json", registerPaymentSchema),
  async (c) => {
    return ok(
      c,
      await registerPayment(
        c.get("actor"),
        c.req.valid("param").userId,
        c.req.valid("json"),
      ),
      201,
    );
  },
);
