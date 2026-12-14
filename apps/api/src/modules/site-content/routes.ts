import { Hono } from "hono";
import { authenticate } from "../../auth/session.js";
import { idParamSchema } from "../../http/list-query.js";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import {
  createBannerSchema,
  noticeSchema,
  reorderBannersSchema,
  updateBannerSchema,
} from "./schemas.js";
import {
  createBanner,
  deleteBanner,
  getAdminSiteContent,
  getPublicSiteContent,
  reorderBanners,
  saveNotice,
  updateBanner,
} from "./service.js";

export const siteContentRoutes = new Hono();

/** What the public site shows now: the notice bar and the home carousel. */
siteContentRoutes.get("/", async (c) => {
  // Short, so an admin's change shows within a minute.
  c.header("Cache-Control", "public, max-age=60");
  return ok(c, await getPublicSiteContent());
});

siteContentRoutes.get("/admin", authenticate, async (c) => {
  return ok(c, await getAdminSiteContent(c.get("actor")));
});

siteContentRoutes.put(
  "/notice",
  authenticate,
  validate("json", noticeSchema),
  async (c) => {
    return ok(c, await saveNotice(c.get("actor"), c.req.valid("json")));
  },
);

siteContentRoutes.post(
  "/banners",
  authenticate,
  validate("json", createBannerSchema),
  async (c) => {
    return ok(c, await createBanner(c.get("actor"), c.req.valid("json")), 201);
  },
);

siteContentRoutes.put(
  "/banners/order",
  authenticate,
  validate("json", reorderBannersSchema),
  async (c) => {
    return ok(c, await reorderBanners(c.get("actor"), c.req.valid("json").ids));
  },
);

siteContentRoutes.put(
  "/banners/:id",
  authenticate,
  validate("param", idParamSchema),
  validate("json", updateBannerSchema),
  async (c) => {
    return ok(
      c,
      await updateBanner(
        c.get("actor"),
        c.req.valid("param").id,
        c.req.valid("json"),
      ),
    );
  },
);

siteContentRoutes.delete(
  "/banners/:id",
  authenticate,
  validate("param", idParamSchema),
  async (c) => {
    return ok(c, await deleteBanner(c.get("actor"), c.req.valid("param").id));
  },
);
