import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { auth } from "./auth/auth.js";
import { env } from "./config/env.js";
import { errorHandler, notFound } from "./middleware/error-handler.js";
import { categoryRoutes } from "./modules/categories/routes.js";
import { featureFlagRoutes } from "./modules/feature-flags/routes.js";
import { featuredRoutes } from "./modules/featured/routes.js";
import { storeFileRoutes } from "./modules/files/routes.js";
import { importRoutes } from "./modules/imports/routes.js";
import { mcpRoutes } from "./modules/mcp/routes.js";
import { notificationRoutes } from "./modules/notifications/routes.js";
import { orderRoutes } from "./modules/orders/routes.js";
import { ownerInviteRoutes } from "./modules/owner-invites/routes.js";
import { planRoutes } from "./modules/plans/routes.js";
import { productCategoryRoutes } from "./modules/product-categories/routes.js";
import { catalogRoutes, productRoutes } from "./modules/products/routes.js";
import { profileRoutes } from "./modules/profile/routes.js";
import { reviewRoutes } from "./modules/reviews/routes.js";
import { siteContentRoutes } from "./modules/site-content/routes.js";
import { statsRoutes } from "./modules/stats/routes.js";
import { storeRoutes } from "./modules/stores/routes.js";
import { subscriptionRoutes } from "./modules/subscriptions/routes.js";
import { systemRoutes } from "./modules/system/routes.js";
import { uploadRoutes } from "./modules/uploads/routes.js";
import { userRoutes } from "./modules/users/routes.js";
import {
  whatsappRoutes,
  whatsappWebhookRoutes,
} from "./modules/whatsapp/routes.js";

export const app = new Hono();

if (env.NODE_ENV !== "test") {
  app.use(logger());
}

app.use(
  "/api/*",
  cors({
    origin: env.WEB_ORIGIN,
    allowHeaders: ["Content-Type", "Authorization", "Idempotency-Key"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    exposeHeaders: ["set-auth-token"],
    credentials: true,
  }),
);
app.all("/api/auth/*", (c) => auth.handler(c.req.raw));
// Where assistants discover how to sign in (RFC 8414 and RFC 9728).
app.all("/.well-known/*", (c) => auth.handler(c.req.raw));
app.route("/mcp", mcpRoutes);

app.onError(errorHandler);
app.notFound(notFound);
app.route("/", systemRoutes);
app.route("/api/categories", categoryRoutes);
app.route("/api/stores", storeRoutes);
app.route("/api/stores", storeFileRoutes);
app.route("/api/owner-invites", ownerInviteRoutes);
app.route("/api/plans", planRoutes);
app.route("/api/subscriptions", subscriptionRoutes);
app.route("/api/uploads", uploadRoutes);
app.route("/api/imports", importRoutes);
app.route("/api/products", productRoutes);
app.route("/api/catalog", catalogRoutes);
app.route("/api/catalog/products", reviewRoutes);
app.route("/api/orders", orderRoutes);
app.route("/api/me", profileRoutes);
app.route("/api/users", userRoutes);
app.route("/api/featured", featuredRoutes);
app.route("/api/product-categories", productCategoryRoutes);
app.route("/api/site-content", siteContentRoutes);
app.route("/api/stats", statsRoutes);
app.route("/api/notifications", notificationRoutes);
app.route("/api/feature-flags", featureFlagRoutes);
app.route("/api/whatsapp", whatsappRoutes);
app.route("/webhooks/whatsapp", whatsappWebhookRoutes);
