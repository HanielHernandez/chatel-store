import type { Currency } from "../../db/schema/catalog.js";
import type { ImportItemError } from "../../db/schema/imports.js";

import {
  currencyNames,
  type ProductImport,
  ProductImportSchema,
} from "../products/schemas.js";

export type CheckedImportItem =
  | { valid: true; product: ProductImport; errors: null }
  | { valid: false; product: null; errors: ImportItemError[] };

/**
 * Checks extracted values against ProductImportSchema, and that the price is
 * in the store's currency, and returns what the
 * `valid` and `errors` columns of an import item should hold.
 */
export function checkImportItem(
  data: unknown,
  storeCurrency: Currency,
): CheckedImportItem {
  const parsed = ProductImportSchema.safeParse(data);

  if (parsed.success) {
    // A store sells in one currency.
    if (parsed.data.currency !== storeCurrency) {
      return {
        valid: false,
        product: null,
        errors: [
          {
            path: "currency",
            message: `Esta tienda vende en ${currencyNames[storeCurrency]}.`,
          },
        ],
      };
    }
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

const fieldNames: Record<string, string> = {
  name: "el nombre",
  price: "el precio",
  currency: "la moneda",
};

/**
 * The schema's errors, flattened to { path, message }, with clearer
 * messages where we know more: a missing value says so, and a value the
 * spreadsheet reader could not read keeps its explanation. Reader notes on
 * other fields (stock, an unsupported currency) are kept too.
 */
export function describeItemErrors(
  data: Record<string, unknown>,
  schemaErrors: ImportItemError[] | null,
  notes: { field: string; message: string }[] = [],
): ImportItemError[] {
  const pending = new Map(notes.map((note) => [note.field, note.message]));
  const errors = (schemaErrors ?? []).map(({ path, message }) => {
    const note = pending.get(path);
    if (note) {
      pending.delete(path);
      return { path, message: note };
    }
    const value = data[path];
    const field = fieldNames[path];
    if (field && (value === null || value === undefined)) {
      return { path, message: `Falta ${field}.` };
    }
    return { path, message };
  });
  for (const [path, message] of pending) {
    errors.push({ path, message });
  }
  return errors;
}

/** The message for a SKU that an earlier item in the same import already uses. */
export function repeatedSkuError(firstPosition: number): ImportItemError {
  return {
    path: "sku",
    message: `Este código ya aparece en el producto ${firstPosition + 1} del archivo.`,
    code: "DUPLICATE_SKU",
  };
}

/** Whether an error is the repeated-SKU flag, including ones saved before errors had codes. */
export function isRepeatedSkuError(error: ImportItemError): boolean {
  return (
    error.code === "DUPLICATE_SKU" ||
    (error.path === "sku" && error.message.startsWith("Este código ya aparece"))
  );
}
