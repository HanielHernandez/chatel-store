import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { auth } from "./auth/auth.js";
import { env } from "./config/env.js";
import { errorHandler, notFound } from "./middleware/error-handler.js";
import { systemRoutes } from "./modules/system/routes.js";

export const app = new Hono();

if (env.NODE_ENV !== "test") {
  app.use(logger());
}

app.use(
  "/api/auth/*",
  cors({
    origin: env.WEB_ORIGIN,
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["POST", "GET", "OPTIONS"],
    exposeHeaders: ["set-auth-token"],
    credentials: true,
  }),
);
app.all("/api/auth/*", (c) => auth.handler(c.req.raw));

app.onError(errorHandler);
app.notFound(notFound);
app.route("/", systemRoutes);
