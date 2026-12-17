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
  categoryId: string | null;
  /** The category's name, for display; null when the product has none. */
  categoryName: string | null;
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
  /** Only products of this category. */
  categoryId?: string;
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
  if (query.categoryId) {
    params.set("categoryId", query.categoryId);
  }
  return apiRequest<PageResult<ProductRecord>>(
    `/api/stores/${encodeURIComponent(storeId)}/products?${params}`,
  );
}

export type AdminProductRecord = ProductRecord & { storeName: string };

/** Products of every store, or of one. Admins only. */
export function listAllProducts(
  query: StoreProductsQuery & { storeId?: string },
) {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  });
  for (const key of ["storeId", "status", "q", "categoryId"] as const) {
    const value = query[key];
    if (value) {
      params.set(key, value);
    }
  }
  return apiRequest<PageResult<AdminProductRecord>>(`/api/products?${params}`);
}

/** An active product as anyone visiting the store sees it. */
export type CatalogProduct = {
  id: string;
  name: string;
  price: number | null;
  currency: ProductCurrency | null;
  imageUrl: string | null;
  categoryId: string | null;
  /** The store tracks stock and has none left. */
  soldOut: boolean;
};

/** A category of a store's public catalog, with its active products. */
export type CatalogCategory = {
  id: string;
  name: string;
  productCount: number;
};

export type CatalogSort =
  | "relevance"
  | "name"
  | "newest"
  | "updated"
  | "price_asc"
  | "price_desc";

export const catalogSortLabels: Record<CatalogSort, string> = {
  relevance: "Relevancia",
  name: "Nombre (A-Z)",
  newest: "Más nuevos",
  updated: "Actualizados recientemente",
  price_asc: "Menor precio",
  price_desc: "Mayor precio",
};

/** A page of the public catalog, with match counts for the category filter. */
export type CatalogPage = PageResult<CatalogProduct> & {
  /** Matches in every category, and per category id, for the same search. */
  facets: { total: number; categories: Record<string, number> };
};

/**
 * A store's active products, searched with typo tolerance when `q` is set;
 * no sign-in needed. Without a sort, results come by relevance when
 * searching and by name otherwise.
 */
export function listCatalogProducts(
  storeId: string,
  query: {
    page: number;
    pageSize: number;
    q?: string;
    categoryId?: string;
    sort?: CatalogSort;
  },
) {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  });
  if (query.q) {
    params.set("q", query.q);
  }
  if (query.sort) {
    params.set("sort", query.sort);
  }
  if (query.categoryId) {
    params.set("categoryId", query.categoryId);
  }
  return apiRequest<CatalogPage>(
    `/api/stores/${encodeURIComponent(storeId)}/catalog/products?${params}`,
  );
}
/** One active product's public page, with the store's contact details. */
export type PublicProduct = {
  id: string;
  name: string;
  description: string | null;
  price: number | null;
  currency: ProductCurrency | null;
  /** Main image first. */
  images: string[];
  /**
   * The store tracks stock and has none left. With variants: every variant
   * is sold out.
   */
  soldOut: boolean;
  /** The choices the buyer must pick one of; empty when there are none. */
  variants: PublicVariant[];
  avgRating: number | null;
  reviewCount: number;
  category: { id: string; name: string } | null;
  store: {
    id: string;
    name: string;
    slug: string;
    avgRating: number | null;
    reviewCount: number;
    description: string | null;
    logoUrl: string | null;
    whatsapp: string | null;
    phone: string | null;
    email: string;
  };
};

/** A choice of a product, such as "Talla M"; `price` is what it sells for. */
export type PublicVariant = {
  id: string;
  name: string;
  price: number | null;
  soldOut: boolean;
};

/** An active product anyone may see; a `404` for anything else. */
export function getPublicProduct(productId: string) {
  return apiRequest<PublicProduct>(
    `/api/catalog/products/${encodeURIComponent(productId)}`,
  );
}

/** One public product from any store, as a search result. */
export type SearchProduct = CatalogProduct & {
  categoryName: string | null;
  storeName: string;
  storeSlug: string;
};

/** A page of products from every store, with category counts and price bounds. */
export type SearchPage = PageResult<SearchProduct> & {
  facets: {
    total: number;
    categories: Record<string, number>;
    /** Lowest and highest price ignoring the slider, or null when none are priced. */
    price: { min: number; max: number } | null;
  };
};

/**
 * Active products from every store. `category` is the category name.
 * `priceMin` and `priceMax` are inclusive. Without a sort, results come by
 * relevance when searching and by name otherwise.
 */
export function searchProducts(query: {
  page: number;
  pageSize: number;
  q?: string;
  category?: string;
  /** Only products of stores in this store category (an id). */
  storeCategory?: string;
  priceMin?: number;
  priceMax?: number;
  sort?: CatalogSort;
}) {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  });
  if (query.q) {
    params.set("q", query.q);
  }
  if (query.category) {
    params.set("category", query.category);
  }
  if (query.storeCategory) {
    params.set("storeCategory", query.storeCategory);
  }
  if (query.priceMin !== undefined) {
    params.set("priceMin", String(query.priceMin));
  }
  if (query.priceMax !== undefined) {
    params.set("priceMax", String(query.priceMax));
  }
  if (query.sort) {
    params.set("sort", query.sort);
  }
  return apiRequest<SearchPage>(`/api/catalog/products?${params}`);
}

/** The first 10 products matching `q`, for the navbar preview. */
export async function suggestProducts(q: string) {
  const params = new URLSearchParams({ q });
  const result = await apiRequest<{ items: SearchProduct[] }>(
    `/api/catalog/products/suggest?${params}`,
  );
  return result.items;
}

/** The store's categories that have active products. */
export function listCatalogCategories(storeId: string) {
  return apiRequest<CatalogCategory[]>(
    `/api/stores/${encodeURIComponent(storeId)}/catalog/categories`,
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

/** The most variants one product can have; the API enforces it too. */
export const maxProductVariants = 50;

/** A variant as the owner edits it. A null price sells at the product's. */
export type ProductVariant = {
  id: string;
  name: string;
  price: number | null;
  stock: number | null;
};

/** A variant to save: a saved one keeps its `id`, a new one has none. */
export type ProductVariantInput = Omit<ProductVariant, "id"> & { id?: string };

/**
 * A product with its images in order (the first is the main image) and its
 * variants in order.
 */
export type ProductDetail = ProductRecord & {
  images: string[];
  variants: ProductVariant[];
};

/** What the product form saves, for a new product or an edit. */
export type ProductInput = {
  name: string;
  description: string | null;
  price: number | null;
  currency: ProductCurrency | null;
  sku: string | null;
  stock: number | null;
  /** One of the store's product categories, or null for none. */
  categoryId: string | null;
  status: ProductStatus;
  images: string[];
  /** Replaces the whole list; with variants, each keeps its own stock. */
  variants: ProductVariantInput[];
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

/** What the AI suggests for a new product from one photo. Never saved. */
export type ProductSuggestion = {
  name: string;
  description: string | null;
  /** `id` is set when the store already has the category. */
  category: { id: string | null; name: string } | null;
  brand: string | null;
  colors: string[];
  sizes: string[];
  /** A rough market estimate, in `currency`. The owner decides. */
  suggestedPrice: number | null;
  confidence: "high" | "medium" | "low";
  currency: ProductCurrency;
};

export function suggestProductFromPhoto(storeId: string, file: File) {
  const body = new FormData();
  body.set("file", file);
  return apiRequest<ProductSuggestion>(
    `/api/stores/${encodeURIComponent(storeId)}/product-suggestion`,
    { method: "POST", body },
  );
}
