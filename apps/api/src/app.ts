import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { auth } from "./auth/auth.js";
import { env } from "./config/env.js";
import { errorHandler, notFound } from "./middleware/error-handler.js";
import { categoryRoutes } from "./modules/categories/routes.js";
import { importRoutes } from "./modules/imports/routes.js";
import { orderRoutes } from "./modules/orders/routes.js";
import { ownerInviteRoutes } from "./modules/owner-invites/routes.js";
import { productCategoryRoutes } from "./modules/product-categories/routes.js";
import { catalogRoutes, productRoutes } from "./modules/products/routes.js";
import { storeRoutes } from "./modules/stores/routes.js";
import { systemRoutes } from "./modules/system/routes.js";
import { uploadRoutes } from "./modules/uploads/routes.js";

export const app = new Hono();

if (env.NODE_ENV !== "test") {
  app.use(logger());
}

app.use(
  "/api/*",
  cors({
    origin: env.WEB_ORIGIN,
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    exposeHeaders: ["set-auth-token"],
    credentials: true,
  }),
);
app.all("/api/auth/*", (c) => auth.handler(c.req.raw));

app.onError(errorHandler);
app.notFound(notFound);
app.route("/", systemRoutes);
app.route("/api/categories", categoryRoutes);
app.route("/api/stores", storeRoutes);
app.route("/api/owner-invites", ownerInviteRoutes);
app.route("/api/uploads", uploadRoutes);
app.route("/api/imports", importRoutes);
app.route("/api/products", productRoutes);
app.route("/api/catalog", catalogRoutes);
app.route("/api/orders", orderRoutes);
app.route("/api/product-categories", productCategoryRoutes);
