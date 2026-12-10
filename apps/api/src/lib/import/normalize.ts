import type { Currency } from "../../db/schema/catalog.js";

export type FieldIssue = { field: string; message: string };

type Parsed<T> = { value: T | null; issue: string | null };

const blank = (value: unknown) =>
  value === null ||
  value === undefined ||
  (typeof value === "string" && value.trim() === "");

/** A trimmed string, or null when the cell is empty. Numbers become text ("1001"). */
export function cleanText(value: unknown): string | null {
  if (blank(value)) {
    return null;
  }
  const text = String(value).replace(/\s+/g, " ").trim();
  return text === "" ? null : text;
}

const usdPattern = /US\s?\$|U\$S|\bUSD\b|d[oó]lar(es)?/i;
const nioPattern = /C\s?\$|\bNIO\b|c[oó]rdoba(s)?/i;
/**
 * Other currency codes a price might carry: currencies we don't accept.
 * A fixed list, so words like "IVA" are not taken for a currency.
 */
const otherCodePattern =
  /\b(MXN|EUR|CRC|HNL|GTQ|SVC|PAB|COP|PEN|ARS|CLP|BRL|CAD|GBP|CNY|JPY)\b/i;

/** NIO or USD when the text says which; null for a bare "$" or no marking. */
export function currencyIn(text: string): Parsed<Currency> {
  if (usdPattern.test(text)) {
    return { value: "USD", issue: null };
  }
  if (nioPattern.test(text)) {
    return { value: "NIO", issue: null };
  }
  const other = otherCodePattern.exec(text)?.[1]?.toUpperCase();
  if (other) {
    return {
      value: null,
      issue: `La moneda ${other} no se admite; usá córdobas (NIO) o dólares (USD).`,
    };
  }
  return { value: null, issue: null };
}

/** A value from a currency column. */
export function parseCurrency(value: unknown): Parsed<Currency> {
  const text = cleanText(value);
  if (!text) {
    return { value: null, issue: null };
  }
  const found = currencyIn(text);
  if (found.value || found.issue) {
    return found;
  }
  return {
    value: null,
    issue: `No reconocimos la moneda "${text}"; usá NIO o USD.`,
  };
}

/**
 * The number in a price or quantity written by hand: "$1,299.00",
 * "1.299,50", "MXN 450". When both "." and "," appear, the last one is the
 * decimal mark. When only one appears once and is followed by exactly three
 * digits ("1,299", "1.299"), it separates thousands; otherwise it is the
 * decimal mark ("12.50", "12,5").
 */
export function parseNumber(text: string): number | null {
  const kept = text.replace(/[^\d.,-]/g, "");
  const negative = /^\s*-|-\s*$|^\(.*\)$/.test(text.trim()) && /\d/.test(kept);
  const digits = kept.replace(/-/g, "");
  if (!/\d/.test(digits)) {
    return null;
  }

  const lastDot = digits.lastIndexOf(".");
  const lastComma = digits.lastIndexOf(",");
  let normalized: string;

  if (lastDot !== -1 && lastComma !== -1) {
    const decimal = lastDot > lastComma ? "." : ",";
    const thousands = decimal === "." ? "," : ".";
    normalized = digits.split(thousands).join("").replace(decimal, ".");
  } else if (lastDot !== -1 || lastComma !== -1) {
    const mark = lastDot !== -1 ? "." : ",";
    const parts = digits.split(mark);
    const [whole = "", fraction = ""] = parts;
    const thousands =
      parts.length > 2 ||
      (fraction.length === 3 && /^[1-9]\d{0,2}$/.test(whole));
    normalized = thousands ? parts.join("") : `${whole}.${fraction}`;
  } else {
    normalized = digits;
  }

  if (!/^\d*\.?\d+$|^\d+\.$/.test(normalized)) {
    return null;
  }
  const number = Number(normalized);
  if (!Number.isFinite(number)) {
    return null;
  }
  return negative ? -number : number;
}

/** A price cell: the amount, plus the currency when the cell names it. */
export function parsePrice(value: unknown): {
  amount: number | null;
  currency: Currency | null;
  issue: string | null;
} {
  if (blank(value)) {
    return { amount: null, currency: null, issue: null };
  }
  if (typeof value === "number") {
    return Number.isFinite(value)
      ? { amount: value, currency: null, issue: null }
      : { amount: null, currency: null, issue: "El precio no es un número." };
  }

  const text = String(value);
  const currency = currencyIn(text);
  const amount = parseNumber(text);
  if (amount === null) {
    return {
      amount: null,
      currency: currency.value,
      issue: `No pudimos leer el precio "${text.trim()}".`,
    };
  }
  return { amount, currency: currency.value, issue: currency.issue };
}

/** A stock cell as a whole number. Fractions are dropped ("12.0" → 12). */
export function parseStock(value: unknown): Parsed<number> {
  if (blank(value)) {
    return { value: null, issue: null };
  }
  const number = typeof value === "number" ? value : parseNumber(String(value));
  if (number === null || !Number.isFinite(number)) {
    return {
      value: null,
      issue: `No pudimos leer la existencia "${String(value).trim()}".`,
    };
  }
  if (number < 0) {
    return { value: null, issue: "La existencia no puede ser negativa." };
  }
  return { value: Math.trunc(number), issue: null };
}
