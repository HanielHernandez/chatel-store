import { Hono } from "hono";
import { authenticate } from "../../auth/session.js";
import { ok } from "../../http/respond.js";
import { listPlans } from "./service.js";

export const planRoutes = new Hono();

// Admins only: the plans offered when inviting an owner.
planRoutes.get("/", authenticate, async (c) => {
  return ok(c, { items: await listPlans(c.get("actor")) });
});
