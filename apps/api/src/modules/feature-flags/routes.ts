import { Hono } from "hono";
import { authenticate } from "../../auth/session.js";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import {
  flagKeyParamSchema,
  flagStoreParamSchema,
  storeIdParamSchema,
  updateFlagSchema,
} from "./schemas.js";
import {
  getFeatureFlag,
  getMyFeatures,
  getStoreFeatures,
  listFeatureFlags,
  setFlagForAll,
  setFlagForStore,
} from "./service.js";

export const featureFlagRoutes = new Hono();

// Registered before `/:key` so these paths never read as a flag key.

/** The flags on for each of the signed-in owner's stores. */
featureFlagRoutes.get("/mine", authenticate, async (c) =>
  ok(c, await getMyFeatures(c.get("actor"))),
);

/** The flags on for one store (its owner or an admin). */
featureFlagRoutes.get(
  "/stores/:storeId",
  authenticate,
  validate("param", storeIdParamSchema),
  async (c) =>
    ok(c, await getStoreFeatures(c.get("actor"), c.req.valid("param").storeId)),
);

// Admins and super admins only, checked in the service.

featureFlagRoutes.get("/", authenticate, async (c) =>
  ok(c, await listFeatureFlags(c.get("actor"))),
);

featureFlagRoutes.get(
  "/:key",
  authenticate,
  validate("param", flagKeyParamSchema),
  async (c) =>
    ok(c, await getFeatureFlag(c.get("actor"), c.req.valid("param").key)),
);

featureFlagRoutes.patch(
  "/:key",
  authenticate,
  validate("param", flagKeyParamSchema),
  validate("json", updateFlagSchema),
  async (c) =>
    ok(
      c,
      await setFlagForAll(
        c.get("actor"),
        c.req.valid("param").key,
        c.req.valid("json").enabledForAll,
      ),
    ),
);

featureFlagRoutes.put(
  "/:key/stores/:storeId",
  authenticate,
  validate("param", flagStoreParamSchema),
  async (c) => {
    const { key, storeId } = c.req.valid("param");
    return ok(c, await setFlagForStore(c.get("actor"), key, storeId, true));
  },
);

featureFlagRoutes.delete(
  "/:key/stores/:storeId",
  authenticate,
  validate("param", flagStoreParamSchema),
  async (c) => {
    const { key, storeId } = c.req.valid("param");
    return ok(c, await setFlagForStore(c.get("actor"), key, storeId, false));
  },
);
