import { Hono } from "hono";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import { recordViewSchema } from "./schemas.js";
import { recordView } from "./service.js";

/**
 * Public page view counter. The web app calls it once when a store page or
 * product page opens. No cookies and no account: the visitor is counted by
 * a daily keyed hash (see `visitorKey`). A store's numbers are at
 * `GET /api/stores/:id/stats`.
 */
export const statsRoutes = new Hono();

function clientIp(header: (name: string) => string | undefined): string {
  return (
    header("cf-connecting-ip") ??
    header("x-forwarded-for")?.split(",")[0]?.trim() ??
    ""
  );
}

statsRoutes.post("/views", validate("json", recordViewSchema), async (c) => {
  const result = await recordView(c.req.valid("json"), {
    ip: clientIp((name) => c.req.header(name)),
    userAgent: c.req.header("user-agent") ?? "",
  });
  return ok(c, result, 202);
});
