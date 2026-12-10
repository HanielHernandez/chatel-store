import { Hono } from "hono";
import { authenticate } from "../../auth/session.js";
import { idParamSchema, listQuerySchema } from "../../http/list-query.js";
import { ok } from "../../http/respond.js";
import { validate } from "../../http/validate.js";
import { createCategorySchema, updateCategorySchema } from "./schemas.js";
import {
  createCategory,
  editCategory,
  getCategories,
  getCategory,
  removeCategory,
} from "./service.js";

export const categoryRoutes = new Hono();

categoryRoutes.get("/", validate("query", listQuerySchema), async (c) => {
  return ok(c, await getCategories(c.req.valid("query")));
});

categoryRoutes.get("/:id", validate("param", idParamSchema), async (c) => {
  return ok(c, await getCategory(c.req.valid("param").id));
});

categoryRoutes.post(
  "/",
  authenticate,
  validate("json", createCategorySchema),
  async (c) => {
    return ok(
      c,
      await createCategory(c.get("actor"), c.req.valid("json")),
      201,
    );
  },
);

categoryRoutes.patch(
  "/:id",
  authenticate,
  validate("param", idParamSchema),
  validate("json", updateCategorySchema),
  async (c) => {
    return ok(
      c,
      await editCategory(
        c.get("actor"),
        c.req.valid("param").id,
        c.req.valid("json"),
      ),
    );
  },
);

categoryRoutes.delete(
  "/:id",
  authenticate,
  validate("param", idParamSchema),
  async (c) => {
    return ok(c, await removeCategory(c.get("actor"), c.req.valid("param").id));
  },
);
