import { Hono } from "hono";
import { ok } from "../../http/respond.js";

export const systemRoutes = new Hono();

systemRoutes.get("/", (c) => {
  return ok(c, { message: "Hello Hono!" });
});

systemRoutes.get("/health", (c) => {
  return ok(c, { ok: true });
});
