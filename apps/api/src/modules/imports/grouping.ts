import { maxProductVariants } from "../../db/schema/catalog.js";
import type { ImportItemError } from "../../db/schema/imports.js";
import { normalizeName } from "./matching.js";

/**
 * Grouping imported items as variants of one product: "Café Las Flores
 * 250 g", "… 500 g" and "… 1 kg" become one product with three variants.
 * Grouping is conservative: only items whose names are the same apart from
 * a trailing size, weight or volume are grouped on their own; the image
 * model groups what the picture shows as one product, and the owner can
 * group or separate anything in the review.
 */

/** The fields every item of a group shares: those of the product. */
export const productLevelFields = [
  "name",
  "description",
  "currency",
  "sku",
  "category",
] as const;

/** The fields each item keeps for its own variant. */
export const variantLevelFields = ["price", "stock"] as const;

/** Most characters in a variant name, as product_variant.name allows. */
export const maxVariantNameLength = 100;

const unit =
  "(?:kgs?|kilos?|kilogramos?|grs?|gramos?|g|mg|lbs?|libras?|oz|onzas?|ml|cc|lts?|litros?|l|gal|galon|galón|galones)";
// "250 g", "250g", "1.5 L", "1,5 lt", "(500 ml)", "- 1 kg", "x 12 oz"
const trailingMeasure = new RegExp(
  `^(.*?[\\p{L}\\p{N}].*?)[\\s,\\-–—/x×]*\\(?\\s*(\\d+(?:[.,]\\d+)?\\s*${unit}\\.?)\\s*\\)?\\s*$`,
  "iu",
);

/**
 * Splits a name that ends in a quantity with a unit into the product's
 * name and the quantity: "Café Las Flores 500 g" gives "Café Las Flores"
 * and "500 g". Null when the name does not end that way, or when nothing
 * with a letter is left before the quantity.
 */
export function splitMeasureSuffix(
  name: string,
): { base: string; variant: string } | null {
  const match = trailingMeasure.exec(name.trim());
  if (!match) {
    return null;
  }
  const base = (match[1] ?? "").trim().replace(/[\s,\-–—/(]+$/u, "");
  const variant = (match[2] ?? "").trim();
  if (!/\p{L}/u.test(base) || variant === "") {
    return null;
  }
  return { base, variant };
}

/**
 * Two variant names that read the same: case, accents and spaces ignored,
 * so "250 g" and "250G" are one variant.
 */
export function variantKey(name: string): string {
  return normalizeName(name).replace(/\s+/g, "");
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function key(value: unknown): string {
  const t = text(value);
  return t === null ? "" : normalizeName(t);
}

/** One item before grouping: its data and, if any, a group the extractor gave it. */
export type GroupableCandidate = {
  data: Record<string, unknown>;
  /** A group named by the extractor (the image model); only within this list. */
  groupKey?: string | null;
  variantName?: string | null;
  /** For a spreadsheet's variant column: the value in that column. */
  variantCell?: string | null;
};

export type GroupedCandidate<T extends GroupableCandidate> = T & {
  groupKey: string | null;
  variantName: string | null;
};

/**
 * Whether these items can safely be one product: the same currency, no two
 * different product codes, distinct variant names, and not more variants
 * than a product holds.
 */
function canGroup(
  members: { data: Record<string, unknown>; variantName: string }[],
): boolean {
  if (members.length < 2 || members.length > maxProductVariants) {
    return false;
  }
  const skus = new Set(members.map((m) => key(m.data.sku)).filter(Boolean));
  const currencies = new Set(
    members.map((m) => key(m.data.currency)).filter(Boolean),
  );
  const categories = new Set(
    members.map((m) => key(m.data.category)).filter(Boolean),
  );
  const names = new Set(members.map((m) => variantKey(m.variantName)));
  return (
    skus.size <= 1 &&
    currencies.size <= 1 &&
    categories.size <= 1 &&
    names.size === members.length &&
    members.every(
      (m) =>
        m.variantName.trim() !== "" &&
        m.variantName.length <= maxVariantNameLength,
    )
  );
}

/**
 * Gives the items of one group the product's fields: the first item's
 * name, currency and code, and the first description and category any of
 * them has.
 */
export function shareProductFields(
  datas: Record<string, unknown>[],
  name?: string,
): Record<string, unknown>[] {
  const first = datas[0] ?? {};
  const shared: Record<string, unknown> = {
    name: name ?? first.name ?? null,
    currency: first.currency ?? null,
    sku: first.sku ?? null,
    description:
      datas.map((data) => text(data.description)).find(Boolean) ?? null,
    category: datas.map((data) => text(data.category)).find(Boolean) ?? null,
  };
  for (const field of productLevelFields) {
    if (shared[field] === undefined) {
      shared[field] = null;
    }
  }
  return datas.map((data) => ({ ...data, ...shared }));
}

/**
 * Groups candidates into products with variants, keeping their order.
 * 1. Groups the extractor named are kept when they pass `canGroup`;
 *    otherwise their items go back to separate products, with the variant
 *    in the name.
 * 2. Separate items with a variant column value and the same name (and
 *    category) are grouped by that value.
 * 3. Separate items whose names differ only by a trailing quantity
 *    ("250 g", "1 kg") are grouped by it.
 * Each group gets a new key from `newKey`; an item of no group has null.
 */
export function groupCandidates<T extends GroupableCandidate>(
  candidates: T[],
  newKey: () => string,
): GroupedCandidate<T>[] {
  const result: GroupedCandidate<T>[] = candidates.map((candidate) => ({
    ...candidate,
    groupKey: null,
    variantName: null,
  }));
  const loose = new Set(result.map((_, index) => index));

  function apply(indexes: number[], variants: string[], base: string) {
    const key = newKey();
    const datas = shareProductFields(
      indexes.map((index) => (result[index] as GroupedCandidate<T>).data),
      base,
    );
    indexes.forEach((index, position) => {
      const item = result[index] as GroupedCandidate<T>;
      result[index] = {
        ...item,
        data: datas[position] as Record<string, unknown>,
        groupKey: key,
        variantName: (variants[position] as string).trim(),
      };
      loose.delete(index);
    });
  }

  // 1. The extractor's groups.
  const named = new Map<string, number[]>();
  candidates.forEach((candidate, index) => {
    if (candidate.groupKey) {
      named.set(candidate.groupKey, [
        ...(named.get(candidate.groupKey) ?? []),
        index,
      ]);
    }
  });
  for (const indexes of named.values()) {
    const members = indexes.map((index) => ({
      data: (candidates[index] as T).data,
      variantName: text((candidates[index] as T).variantName) ?? "",
    }));
    const base = text(members[0]?.data.name);
    if (base !== null && canGroup(members)) {
      apply(
        indexes,
        members.map((m) => m.variantName),
        base,
      );
    } else {
      // Back to separate products: put the variant in the name.
      for (const index of indexes) {
        const item = result[index] as GroupedCandidate<T>;
        const name = text(item.data.name);
        const variant = text(candidates[index]?.variantName);
        if (
          name !== null &&
          variant !== null &&
          !key(name).includes(key(variant))
        ) {
          result[index] = {
            ...item,
            data: { ...item.data, name: `${name} ${variant}` },
          };
        }
      }
    }
  }

  // 2. A variant column: the same name, a different value in that column.
  const byName = new Map<string, number[]>();
  for (const index of loose) {
    const item = result[index] as GroupedCandidate<T>;
    if (text(item.variantCell) === null || key(item.data.name) === "") {
      continue;
    }
    const groupKey = `${key(item.data.name)}|${key(item.data.category)}`;
    byName.set(groupKey, [...(byName.get(groupKey) ?? []), index]);
  }
  for (const indexes of byName.values()) {
    const members = indexes.map((index) => ({
      data: (result[index] as GroupedCandidate<T>).data,
      variantName:
        text((result[index] as GroupedCandidate<T>).variantCell) ?? "",
    }));
    if (canGroup(members)) {
      apply(
        indexes,
        members.map((m) => m.variantName),
        text(members[0]?.data.name) as string,
      );
    }
  }

  // 3. Names that differ only by a trailing quantity.
  const byBase = new Map<
    string,
    { index: number; base: string; variant: string }[]
  >();
  for (const index of [...loose].sort((a, b) => a - b)) {
    const item = result[index] as GroupedCandidate<T>;
    const name = text(item.data.name);
    const split = name === null ? null : splitMeasureSuffix(name);
    if (split === null) {
      continue;
    }
    const groupKey = `${normalizeName(split.base)}|${key(item.data.category)}`;
    byBase.set(groupKey, [
      ...(byBase.get(groupKey) ?? []),
      { index, ...split },
    ]);
  }
  for (const entries of byBase.values()) {
    const members = entries.map((entry) => ({
      data: (result[entry.index] as GroupedCandidate<T>).data,
      variantName: entry.variant,
    }));
    if (canGroup(members)) {
      apply(
        entries.map((entry) => entry.index),
        entries.map((entry) => entry.variant),
        (entries[0] as { base: string }).base,
      );
    }
  }

  return result;
}

/** An item as far as variant checks go. */
export type VariantCheckItem = {
  id: string;
  groupId: string | null;
  variantName: string | null;
  position: number;
  action: string;
};

/**
 * The variant problems of each grouped item: a missing variant name, or
 * one another item of the group already uses (ignoring case and accents).
 * Items not in a group, or skipped, have none.
 */
export function variantErrors(
  items: VariantCheckItem[],
): Map<string, ImportItemError[]> {
  const errors = new Map<string, ImportItemError[]>();
  const seen = new Map<string, Map<string, number>>();
  const ordered = [...items].sort(
    (a, b) => a.position - b.position || a.id.localeCompare(b.id),
  );
  for (const item of ordered) {
    if (item.groupId === null || item.action === "skip") {
      continue;
    }
    const name = text(item.variantName);
    if (name === null) {
      errors.set(item.id, [
        {
          path: "variantName",
          message: "Falta el nombre de la variante.",
          code: "VARIANT_NAME",
        },
      ]);
      continue;
    }
    if (name.length > maxVariantNameLength) {
      errors.set(item.id, [
        {
          path: "variantName",
          message: `El nombre de la variante puede tener hasta ${maxVariantNameLength} caracteres.`,
          code: "VARIANT_NAME",
        },
      ]);
      continue;
    }
    const names = seen.get(item.groupId) ?? new Map<string, number>();
    seen.set(item.groupId, names);
    const normalized = variantKey(name);
    if (names.has(normalized)) {
      errors.set(item.id, [
        {
          path: "variantName",
          message: "Otra variante de este producto ya tiene este nombre.",
          code: "VARIANT_NAME",
        },
      ]);
      continue;
    }
    names.set(normalized, item.position);
  }
  return errors;
}

/** Whether an error is one `variantErrors` computes. */
export function isVariantError(error: ImportItemError): boolean {
  return error.code === "VARIANT_NAME";
}

/**
 * The product name and each item's variant name when the owner groups
 * items by hand. Items already in a group keep their variant name. For the
 * rest: when all names end in a quantity after the same words, those words
 * and the quantities; otherwise the words all names start with, and what
 * follows them. A name with nothing after the shared words gets no variant
 * name, for the owner to write.
 */
export function namesForManualGroup(
  items: { name: string | null; variantName: string | null }[],
  requestedName?: string | null,
): { name: string; variants: (string | null)[] } {
  const names = items.map((item) => item.name?.trim() ?? "");
  const splits = names.map((name) => splitMeasureSuffix(name));
  if (
    !requestedName &&
    splits.every((split) => split !== null) &&
    new Set(splits.map((split) => normalizeName(split?.base ?? ""))).size === 1
  ) {
    return {
      name: splits[0]?.base as string,
      variants: items.map(
        (item, index) =>
          text(item.variantName) ?? splits[index]?.variant ?? null,
      ),
    };
  }

  const words = names.map((name) => name.split(/\s+/).filter(Boolean));
  let shared = 0;
  const first = words[0] ?? [];
  while (
    shared < first.length &&
    words.every(
      (list) =>
        list[shared] !== undefined &&
        normalizeName(list[shared] as string) ===
          normalizeName(first[shared] as string),
    )
  ) {
    shared += 1;
  }
  // "Galletas de avena" and "Galletas de chocolate": the product is
  // "Galletas", not "Galletas de".
  while (
    shared > 0 &&
    connectors.has(normalizeName(first[shared - 1] as string))
  ) {
    shared -= 1;
  }
  const prefix = first.slice(0, shared).join(" ");
  const name =
    text(requestedName) ?? (prefix !== "" ? prefix : (names[0] ?? ""));
  const nameWords = name.split(/\s+/).filter(Boolean);
  const variants = items.map((item, index) => {
    const own = text(item.variantName);
    if (own !== null) {
      return own;
    }
    const list = words[index] ?? [];
    const starts = nameWords.every(
      (word, at) =>
        list[at] !== undefined &&
        normalizeName(list[at] as string) === normalizeName(word),
    );
    let restWords = starts ? list.slice(nameWords.length) : list;
    if (
      starts &&
      restWords.length > 1 &&
      connectors.has(normalizeName(restWords[0] as string))
    ) {
      restWords = restWords.slice(1);
    }
    const rest = restWords
      .join(" ")
      .replace(/^[\s,\-–—/(]+|[\s)]+$/gu, "")
      .trim();
    return rest === "" || normalizeName(rest) === normalizeName(name)
      ? null
      : rest.slice(0, maxVariantNameLength);
  });
  return { name, variants };
}

/** Words that join a product to its presentation: "de", "con", "sabor"… */
const connectors = new Set([
  "de",
  "del",
  "con",
  "sin",
  "en",
  "para",
  "y",
  "sabor",
  "color",
  "-",
]);

/** The name an item takes when it leaves its group: "Café 500 g". */
export function nameOutsideGroup(
  name: string | null,
  variantName: string | null,
): string | null {
  const base = text(name);
  const variant = text(variantName);
  if (variant === null) {
    return base;
  }
  if (base === null) {
    return variant;
  }
  return normalizeName(base).includes(normalizeName(variant))
    ? base
    : `${base} ${variant}`;
}
