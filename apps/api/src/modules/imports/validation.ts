import type { ImportItemError } from "../../db/schema/imports.js";
import {
  type ProductImport,
  ProductImportSchema,
} from "../products/schemas.js";

export type CheckedImportItem =
  | { valid: true; product: ProductImport; errors: null }
  | { valid: false; product: null; errors: ImportItemError[] };

/**
 * Checks extracted values against ProductImportSchema and returns what the
 * `valid` and `errors` columns of an import item should hold.
 */
export function checkImportItem(data: unknown): CheckedImportItem {
  const parsed = ProductImportSchema.safeParse(data);

  if (parsed.success) {
    return { valid: true, product: parsed.data, errors: null };
  }

  return {
    valid: false,
    product: null,
    errors: parsed.error.issues.map((issue) => ({
      path: issue.path.map(String).join("."),
      message: issue.message,
    })),
  };
}
