import { Hono } from "hono";
import { authenticate } from "../../auth/session.js";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import {
  acceptOwnerInviteSchema,
  createOwnerInviteSchema,
  previewOwnerInviteSchema,
} from "./schemas.js";
import {
  acceptOwnerInvite,
  inviteOwner,
  previewOwnerInvite,
} from "./service.js";

export const ownerInviteRoutes = new Hono();

ownerInviteRoutes.post(
  "/",
  authenticate,
  validate("json", createOwnerInviteSchema),
  async (c) => {
    return ok(
      c,
      await inviteOwner(c.get("actor"), c.req.valid("json").email),
      201,
    );
  },
);

ownerInviteRoutes.get(
  "/preview",
  validate("query", previewOwnerInviteSchema),
  (c) => {
    return ok(c, previewOwnerInvite(c.req.valid("query").token));
  },
);

ownerInviteRoutes.post(
  "/accept",
  validate("json", acceptOwnerInviteSchema),
  async (c) => {
    const { token, password } = c.req.valid("json");
    return ok(c, await acceptOwnerInvite({ token, password }), 201);
  },
);
