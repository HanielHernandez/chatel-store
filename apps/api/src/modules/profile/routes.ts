import { Hono } from "hono";
import { authenticate } from "../../auth/session.js";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import { updateProfileSchema } from "./schemas.js";
import { getProfile, updateProfile } from "./service.js";

/** The signed-in user's own account, at `/api/me`. */
export const profileRoutes = new Hono();

profileRoutes.get("/", authenticate, async (c) => {
  return ok(c, await getProfile(c.get("actor")));
});

profileRoutes.patch(
  "/",
  authenticate,
  validate("json", updateProfileSchema),
  async (c) => {
    return ok(c, await updateProfile(c.get("actor"), c.req.valid("json")));
  },
);
