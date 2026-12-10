import type { ImportItemAction } from "../../db/schema/imports.js";

export type MatchableProduct = { id: string; name: string; sku: string | null };

export type ProductMatch = {
  action: Extract<ImportItemAction, "create" | "update">;
  matchedProductId: string | null;
};

/** Case, accents and spacing ignored: "Café  Molido" and "cafe molido" match. */
export function normalizeName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeSku(sku: string): string {
  return sku.trim().toLowerCase();
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

/**
 * Matches imported items to a store's existing products. An item with a
 * SKU matches only by SKU, ignoring case, as the database's uniqueness
 * rule does. An item without one matches by normalized name, and only when
 * exactly one product has that name: an ambiguous name creates a product.
 */
export function productMatcher(products: MatchableProduct[]) {
  const bySku = new Map<string, string>();
  const byName = new Map<string, string[]>();
  for (const product of products) {
    if (product.sku) {
      bySku.set(normalizeSku(product.sku), product.id);
    }
    const name = normalizeName(product.name);
    byName.set(name, [...(byName.get(name) ?? []), product.id]);
  }

  return (data: Record<string, unknown>): ProductMatch => {
    const sku = text(data.sku);
    if (sku) {
      const id = bySku.get(normalizeSku(sku));
      return id
        ? { action: "update", matchedProductId: id }
        : { action: "create", matchedProductId: null };
    }

    const name = text(data.name);
    const ids = name ? (byName.get(normalizeName(name)) ?? []) : [];
    return ids.length === 1 && ids[0]
      ? { action: "update", matchedProductId: ids[0] }
      : { action: "create", matchedProductId: null };
  };
}

/** The normalized SKU of an item, for spotting repeats within one file. */
export function skuKey(data: Record<string, unknown>): string | null {
  const sku = text(data.sku);
  return sku ? normalizeSku(sku) : null;
}
