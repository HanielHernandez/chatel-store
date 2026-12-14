import type { AuthUser } from "../../auth/session.js";
import { isUniqueViolation } from "../../db/postgres.js";
import { maxProductCategories } from "../../db/schema/catalog.js";
import { ApiError } from "../../http/errors.js";
import { canManageStore } from "../stores/access.js";
import { findActiveStore } from "../stores/repository.js";
import {
  categoryKey,
  categoryLimitError,
  countProductsByCategory,
  findCategory,
  insertCategory,
  listStoreCategories,
  nextSortOrder,
  type ProductCategoryRow,
  setCategoryOrder,
  softDeleteCategory,
  updateCategoryRow,
} from "./repository.js";
import type {
  CreateProductCategoryInput,
  ProductCategoryResponse,
  ReorderProductCategoriesInput,
  UpdateProductCategoryInput,
} from "./schemas.js";

function toResponse(
  row: ProductCategoryRow,
  productCount: number,
): ProductCategoryResponse {
  return {
    id: row.id,
    storeId: row.storeId,
    name: row.name,
    sortOrder: row.sortOrder,
    productCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** The store, if the actor may manage it. */
async function managedStore(actor: AuthUser, storeId: string) {
  const store = await findActiveStore(storeId);
  if (!store) {
    throw new ApiError(404, "NOT_FOUND", "Store was not found.");
  }
  if (!canManageStore(actor, store.ownerUserId)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "You cannot manage this store's categories.",
    );
  }
  return store;
}

/**
 * A category of a store the actor manages. Someone else's category answers
 * like a missing one.
 */
async function managedCategory(
  actor: AuthUser,
  id: string,
): Promise<ProductCategoryRow> {
  const category = await findCategory(id);
  const store = category ? await findActiveStore(category.storeId) : null;
  if (!category || !store || !canManageStore(actor, store.ownerUserId)) {
    throw new ApiError(404, "NOT_FOUND", "Category was not found.");
  }
  return category;
}

function nameTaken(): ApiError {
  return new ApiError(
    409,
    "CATEGORY_NAME_TAKEN",
    "Ya tenés una categoría con ese nombre.",
    {
      formErrors: [],
      fieldErrors: { name: ["Ya tenés una categoría con ese nombre."] },
    },
  );
}

/**
 * Whether another live category of the store has this name. Accents count
 * as the same letter, so "Cafe" and "Café" can't both exist.
 */
function sameNameExists(
  categories: ProductCategoryRow[],
  name: string,
  exceptId?: string,
): boolean {
  const key = categoryKey(name);
  return categories.some(
    (category) =>
      category.id !== exceptId && categoryKey(category.name) === key,
  );
}

/**
 * Every category of a store, in display order. A store has at most
 * `maxProductCategories`, so the list is not paginated.
 */
export async function listProductCategories(
  actor: AuthUser,
  storeId: string,
): Promise<ProductCategoryResponse[]> {
  const store = await managedStore(actor, storeId);
  const [rows, counts] = await Promise.all([
    listStoreCategories(store.id),
    countProductsByCategory(store.id),
  ]);
  return rows.map((row) => toResponse(row, counts.get(row.id) ?? 0));
}

export async function createProductCategory(
  actor: AuthUser,
  storeId: string,
  input: CreateProductCategoryInput,
): Promise<ProductCategoryResponse> {
  const store = await managedStore(actor, storeId);
  const existing = await listStoreCategories(store.id);
  if (sameNameExists(existing, input.name)) {
    throw nameTaken();
  }
  if (existing.length >= maxProductCategories) {
    throw categoryLimitError();
  }
  try {
    const row = await insertCategory(store.id, {
      name: input.name,
      sortOrder: input.sortOrder ?? (await nextSortOrder(store.id)),
    });
    return toResponse(row, 0);
  } catch (error) {
    // Another request created the name between the check and the insert.
    if (isUniqueViolation(error)) {
      throw nameTaken();
    }
    throw error;
  }
}

export async function updateProductCategory(
  actor: AuthUser,
  id: string,
  input: UpdateProductCategoryInput,
): Promise<ProductCategoryResponse> {
  const current = await managedCategory(actor, id);
  if (
    input.name !== undefined &&
    sameNameExists(await listStoreCategories(current.storeId), input.name, id)
  ) {
    throw nameTaken();
  }
  let row: ProductCategoryRow | null;
  try {
    row = await updateCategoryRow(id, input);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw nameTaken();
    }
    throw error;
  }
  if (!row) {
    throw new ApiError(404, "NOT_FOUND", "Category was not found.");
  }
  const counts = await countProductsByCategory(row.storeId);
  return toResponse(row, counts.get(row.id) ?? 0);
}

/** Deletes a category. Its products stay, without a category. */
export async function deleteProductCategory(
  actor: AuthUser,
  id: string,
): Promise<{ id: string }> {
  const category = await managedCategory(actor, id);
  if (!(await softDeleteCategory(category.id))) {
    throw new ApiError(404, "NOT_FOUND", "Category was not found.");
  }
  return { id: category.id };
}

/**
 * Puts the store's categories in the given order, which must name each of
 * its live categories once. Returns the list in its new order.
 */
export async function reorderProductCategories(
  actor: AuthUser,
  storeId: string,
  input: ReorderProductCategoriesInput,
): Promise<ProductCategoryResponse[]> {
  const store = await managedStore(actor, storeId);
  const current = await listStoreCategories(store.id);
  const wanted = new Set(input.ids);
  if (
    wanted.size !== input.ids.length ||
    wanted.size !== current.length ||
    current.some((category) => !wanted.has(category.id))
  ) {
    throw new ApiError(
      409,
      "CATEGORY_ORDER_STALE",
      "Las categorías cambiaron mientras las ordenabas. Recargá la página e intentá de nuevo.",
    );
  }
  await setCategoryOrder(store.id, input.ids);
  return listProductCategories(actor, store.id);
}
