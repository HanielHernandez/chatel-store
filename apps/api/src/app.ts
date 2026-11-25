import { Hono } from "hono";
import { logger } from "hono/logger";
import { env } from "./config/env.js";
import { errorHandler, notFound } from "./middleware/error-handler.js";
import { systemRoutes } from "./modules/system/routes.js";

export const app = new Hono();

if (env.NODE_ENV !== "test") {
  app.use(logger());
}

app.onError(errorHandler);
app.notFound(notFound);
app.route("/", systemRoutes);
