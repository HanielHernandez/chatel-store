import { z } from "zod";
import { currencies } from "../../db/schema/catalog.js";

/** The largest price numeric(12, 2) can hold. */
const maxPrice = 9_999_999_999.99;

function hasAtMostTwoDecimals(value: number): boolean {
  const cents = value * 100;
  return Math.abs(cents - Math.round(cents)) < 1e-6;
}

/**
 * Product field rules, matching the `product` table. Every product schema
 * (catalog edits, imports) builds on these so the rules live in one place.
 */
export const productFields = {
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(5000).nullable(),
  price: z.number().nonnegative().max(maxPrice).refine(hasAtMostTwoDecimals, {
    message: "Price can have at most two decimals.",
  }),
  currency: z.enum(currencies),
  sku: z.string().trim().min(1).max(100).nullable(),
} as const;

/**
 * One product as an import must deliver it before it can be created or
 * update an existing product. Price and currency are required and have no
 * default: a value the source did not state is reported as an error for the
 * owner to fix, never filled in.
 */
export const ProductImportSchema = z.object({
  name: productFields.name,
  description: productFields.description.optional().default(null),
  price: productFields.price,
  currency: productFields.currency,
  sku: productFields.sku.optional().default(null),
});

export type ProductImport = z.infer<typeof ProductImportSchema>;
export type ProductImportInput = z.input<typeof ProductImportSchema>;
