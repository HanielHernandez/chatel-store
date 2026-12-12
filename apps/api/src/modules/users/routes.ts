import { Hono } from "hono";
import { authenticate } from "../../auth/session.js";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import { listUsersQuerySchema } from "./schemas.js";
import { listUsers } from "./service.js";

/** Accounts, for super admins only. */
export const userRoutes = new Hono();

userRoutes.get(
  "/",
  authenticate,
  validate("query", listUsersQuerySchema),
  async (c) => {
    return ok(c, await listUsers(c.get("actor"), c.req.valid("query")));
  },
);
