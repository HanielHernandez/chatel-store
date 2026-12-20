import { Hono } from "hono";
import { authenticate } from "../../auth/session.js";
import {
  runInBackground,
  runInBackgroundWithDatabase,
} from "../../http/background.js";
import { idParamSchema } from "../../http/list-query.js";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import { tellBuyerAboutOrder } from "../whatsapp/service.js";
import {
  createOrderSchema,
  idempotencyHeaderSchema,
  listAllOrdersQuerySchema,
  listOrdersQuerySchema,
  updateOrderPricingSchema,
  updateOrderStatusSchema,
} from "./schemas.js";
import {
  archiveCompletedOrders,
  getOrder,
  listAllOrders,
  listMyOrders,
  listStoreOrders,
  placeOrder,
  updateOrderPricing,
  updateOrderStatus,
} from "./service.js";

/** Orders. A store's orders are `GET /api/orders/stores/:id`. */
export const orderRoutes = new Hono();

orderRoutes.post(
  "/",
  authenticate,
  validate("header", idempotencyHeaderSchema),
  validate("json", createOrderSchema),
  async (c) => {
    const { order, created } = await placeOrder(
      c.get("actor"),
      c.req.valid("json"),
      c.req.valid("header")["idempotency-key"],
      (work) => runInBackground(c, work),
    );
    return ok(c, order, created ? 201 : 200);
  },
);

orderRoutes.get(
  "/",
  authenticate,
  validate("query", listOrdersQuerySchema),
  async (c) => {
    return ok(c, await listMyOrders(c.get("actor"), c.req.valid("query")));
  },
);

// Before "/:id", which would take "admin" as an order id.
orderRoutes.get(
  "/admin",
  authenticate,
  validate("query", listAllOrdersQuerySchema),
  async (c) => {
    return ok(c, await listAllOrders(c.get("actor"), c.req.valid("query")));
  },
);

orderRoutes.get(
  "/stores/:id",
  authenticate,
  validate("param", idParamSchema),
  validate("query", listOrdersQuerySchema),
  async (c) => {
    return ok(
      c,
      await listStoreOrders(
        c.get("actor"),
        c.req.valid("param").id,
        c.req.valid("query"),
      ),
    );
  },
);

orderRoutes.post(
  "/stores/:id/archive-completed",
  authenticate,
  validate("param", idParamSchema),
  async (c) => {
    return ok(
      c,
      await archiveCompletedOrders(c.get("actor"), c.req.valid("param").id),
    );
  },
);

orderRoutes.get(
  "/:id",
  authenticate,
  validate("param", idParamSchema),
  async (c) => {
    return ok(c, await getOrder(c.get("actor"), c.req.valid("param").id));
  },
);

orderRoutes.patch(
  "/:id/status",
  authenticate,
  validate("param", idParamSchema),
  validate("json", updateOrderStatusSchema),
  async (c) => {
    const order = await updateOrderStatus(
      c.get("actor"),
      c.req.valid("param").id,
      c.req.valid("json"),
    );
    // A WhatsApp buyer has no account to notify: tell them on WhatsApp,
    // only when this request moved it (not a repeated request).
    const last = order.statusHistory.at(-1);
    if (
      order.source === "whatsapp" &&
      last?.status === order.status &&
      Date.now() - Date.parse(last.at) < 60_000
    ) {
      runInBackgroundWithDatabase(c, tellBuyerAboutOrder(order.id));
    }
    return ok(c, order);
  },
);

orderRoutes.patch(
  "/:id/pricing",
  authenticate,
  validate("param", idParamSchema),
  validate("json", updateOrderPricingSchema),
  async (c) => {
    return ok(
      c,
      await updateOrderPricing(
        c.get("actor"),
        c.req.valid("param").id,
        c.req.valid("json"),
      ),
    );
  },
);
