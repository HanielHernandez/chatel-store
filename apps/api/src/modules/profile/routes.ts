import { Hono } from "hono";
import { authenticate } from "../../auth/session.js";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import { updateProfileSchema } from "./schemas.js";
import { getProfile, markTourSeen, updateProfile } from "./service.js";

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

/** The owner finished or skipped the dashboard walkthrough. */
profileRoutes.post("/owner-tour", authenticate, async (c) => {
  return ok(c, await markTourSeen(c.get("actor"), "owner"));
});

/** The buyer finished or skipped the marketplace walkthrough. */
profileRoutes.post("/customer-tour", authenticate, async (c) => {
  return ok(c, await markTourSeen(c.get("actor"), "customer"));
});
