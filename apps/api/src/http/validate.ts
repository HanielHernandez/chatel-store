import { zValidator } from "@hono/zod-validator";
import type { ValidationTargets } from "hono";
import { flattenError, type ZodType } from "zod";
import { errorBody } from "./respond.js";

export function validate<
  Schema extends ZodType,
  Target extends keyof ValidationTargets,
>(target: Target, schema: Schema) {
  return zValidator(target, schema, (result, c) => {
    if (!result.success) {
      return c.json(
        errorBody(
          "VALIDATION_ERROR",
          "Request validation failed",
          flattenError(result.error),
        ),
        400,
      );
    }
  });
}
