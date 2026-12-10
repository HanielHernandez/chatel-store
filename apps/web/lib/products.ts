import { ApiRequestError, apiRequest } from "@/lib/api";
import type { PageResult } from "@/lib/catalog";

export type ProductStatus = "DRAFT" | "ACTIVE" | "ARCHIVED";
export type ProductCurrency = "NIO" | "USD";

export type ProductRecord = {
  id: string;
  storeId: string;
  name: string;
  description: string | null;
  price: number | null;
  currency: ProductCurrency | null;
  sku: string | null;
  stock: number | null;
  imageUrl: string | null;
  status: ProductStatus;
  createdAt: string;
  updatedAt: string;
};

export const productStatusLabels: Record<ProductStatus, string> = {
  ACTIVE: "Activo",
  DRAFT: "Borrador",
  ARCHIVED: "Archivado",
};

export type StoreProductsQuery = {
  page: number;
  pageSize: number;
  /** One status, or every status when left out. */
  status?: ProductStatus;
  q?: string;
};

/** A store's products of every status, for its owner. */
export function listStoreProducts(storeId: string, query: StoreProductsQuery) {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  });
  if (query.status) {
    params.set("status", query.status);
  }
  if (query.q) {
    params.set("q", query.q);
  }
  return apiRequest<PageResult<ProductRecord>>(
    `/api/stores/${encodeURIComponent(storeId)}/products?${params}`,
  );
}

export function formatProductPrice(
  price: number | null,
  currency: ProductCurrency | null,
): string {
  if (price === null) {
    return "Sin precio";
  }
  const amount = new Intl.NumberFormat("es-NI", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(price);
  if (currency === "USD") {
    return `US$ ${amount}`;
  }
  if (currency === "NIO") {
    return `C$ ${amount}`;
  }
  return amount;
}

/** The most images one product can have; the API enforces it too. */
export const maxProductImages = 8;

/** A product with its images in order; the first is the main image. */
export type ProductDetail = ProductRecord & { images: string[] };

/** What the product form saves, for a new product or an edit. */
export type ProductInput = {
  name: string;
  description: string | null;
  price: number | null;
  currency: ProductCurrency | null;
  sku: string | null;
  stock: number | null;
  status: ProductStatus;
  images: string[];
};

export function getProduct(id: string) {
  return apiRequest<ProductDetail>(`/api/products/${encodeURIComponent(id)}`);
}

export function createProduct(storeId: string, input: ProductInput) {
  return apiRequest<ProductDetail>(
    `/api/stores/${encodeURIComponent(storeId)}/products`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function updateProduct(id: string, input: Partial<ProductInput>) {
  return apiRequest<ProductDetail>(`/api/products/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function deleteProduct(id: string) {
  return apiRequest<{ id: string }>(`/api/products/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

/** Whether the API wrote this error's messages for the seller, in Spanish. */
function sellerFacing(caught: unknown): caught is ApiRequestError {
  return (
    caught instanceof ApiRequestError &&
    caught.serverMessage !== null &&
    (caught.code === "SKU_TAKEN" ||
      (caught.code === "VALIDATION_ERROR" &&
        caught.serverMessage.startsWith("Revisá")))
  );
}

/**
 * The API's message for each field it refused, by field name. Only the
 * product rules' Spanish messages; schema errors get the form's own checks.
 */
export function productFieldErrors(
  caught: unknown,
): Partial<Record<keyof ProductInput, string>> {
  if (!sellerFacing(caught)) {
    return {};
  }
  const details = caught.details as
    | { fieldErrors?: Record<string, string[] | undefined> }
    | undefined;
  const result: Partial<Record<keyof ProductInput, string>> = {};
  for (const [field, messages] of Object.entries(details?.fieldErrors ?? {})) {
    const message = messages?.[0];
    if (message) {
      result[field as keyof ProductInput] = message;
    }
  }
  return result;
}

/** A message for a failed product request, in the API's words when it wrote one for people. */
export function productErrorMessage(caught: unknown, fallback: string): string {
  if (sellerFacing(caught) && caught.serverMessage) {
    return caught.serverMessage;
  }
  return caught instanceof Error ? caught.message : fallback;
}

/**
 * Reads a number the way a seller types it: "1250", "12.50", "12,50",
 * "1,250.50" or "1.250,50". When both marks appear, the last one is the
 * decimal mark. Null when empty, "invalid" when it is not a number.
 */
export function parseTypedNumber(text: string): number | null | "invalid" {
  const trimmed = text.trim();
  if (!trimmed) {
    return null;
  }
  const kept = trimmed.replace(/[^\d.,-]/g, "");
  const lastDot = kept.lastIndexOf(".");
  const lastComma = kept.lastIndexOf(",");
  let normalized = kept;
  if (lastDot !== -1 && lastComma !== -1) {
    const decimal = lastDot > lastComma ? "." : ",";
    const thousands = decimal === "." ? "," : ".";
    normalized = kept.split(thousands).join("").replace(decimal, ".");
  } else if (lastComma !== -1) {
    normalized = kept.replace(",", ".");
  }
  if (!/^-?\d*\.?\d+$/.test(normalized)) {
    return "invalid";
  }
  return Number(normalized);
}
