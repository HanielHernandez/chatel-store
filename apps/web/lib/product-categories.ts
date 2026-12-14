import { ApiRequestError, apiRequest } from "@/lib/api";

/** One of a store's own product categories, such as "Bebidas". */
export type ProductCategory = {
  id: string;
  storeId: string;
  name: string;
  sortOrder: number;
  /** Products of the store, of any status, in this category. */
  productCount: number;
  createdAt: string;
  updatedAt: string;
};

/** Every category of a store, in display order. */
export function listProductCategories(storeId: string) {
  return apiRequest<ProductCategory[]>(
    `/api/stores/${encodeURIComponent(storeId)}/product-categories`,
  );
}

export function createProductCategory(storeId: string, name: string) {
  return apiRequest<ProductCategory>(
    `/api/stores/${encodeURIComponent(storeId)}/product-categories`,
    { method: "POST", body: JSON.stringify({ name }) },
  );
}

export function renameProductCategory(id: string, name: string) {
  return apiRequest<ProductCategory>(
    `/api/product-categories/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify({ name }) },
  );
}

/** Saves the order of all the store's categories, first to last. */
export function reorderProductCategories(storeId: string, ids: string[]) {
  return apiRequest<ProductCategory[]>(
    `/api/stores/${encodeURIComponent(storeId)}/product-categories/order`,
    { method: "PUT", body: JSON.stringify({ ids }) },
  );
}

/** Deletes a category; its products stay, without a category. */
export function deleteProductCategory(id: string) {
  return apiRequest<{ id: string }>(
    `/api/product-categories/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

/** The API's own message for the errors it writes for the seller. */
export function categoryErrorMessage(
  caught: unknown,
  fallback: string,
): string {
  if (
    caught instanceof ApiRequestError &&
    (caught.code === "CATEGORY_NAME_TAKEN" ||
      caught.code === "CATEGORY_LIMIT" ||
      caught.code === "CATEGORY_ORDER_STALE") &&
    caught.serverMessage
  ) {
    return caught.serverMessage;
  }
  return fallback;
}

/** The longest category name the API accepts. */
export const maxCategoryNameLength = 100;
