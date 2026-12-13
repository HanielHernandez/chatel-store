import { Hono } from "hono";
import { authenticate } from "../../auth/session.js";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import {
  acceptOwnerInviteSchema,
  createOwnerInviteSchema,
  listOwnerInvitesQuerySchema,
  previewOwnerInviteSchema,
} from "./schemas.js";
import {
  acceptOwnerInvite,
  inviteOwner,
  listOwnerInvites,
  previewOwnerInvite,
} from "./service.js";

export const ownerInviteRoutes = new Hono();

// Admins only: every invitation with its plan and payment receipt.
ownerInviteRoutes.get(
  "/",
  authenticate,
  validate("query", listOwnerInvitesQuerySchema),
  async (c) => {
    return ok(c, await listOwnerInvites(c.get("actor"), c.req.valid("query")));
  },
);

ownerInviteRoutes.post(
  "/",
  authenticate,
  validate("json", createOwnerInviteSchema),
  async (c) => {
    return ok(c, await inviteOwner(c.get("actor"), c.req.valid("json")), 201);
  },
);

ownerInviteRoutes.get(
  "/preview",
  validate("query", previewOwnerInviteSchema),
  async (c) => {
    return ok(c, await previewOwnerInvite(c.req.valid("query").token));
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
