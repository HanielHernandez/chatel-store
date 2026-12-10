import { randomUUID } from "node:crypto";
import { isAdminRole } from "../../auth/roles.js";
import type { AuthUser } from "../../auth/session.js";
import { isUniqueViolation } from "../../db/postgres.js";
import { ApiError } from "../../http/errors.js";
import type { ListQuery, Page } from "../../http/list-query.js";
import {
  type CategoryRow,
  findActiveCategory,
  findActiveCategoryByName,
  insertCategory,
  listCategories,
  softDeleteCategory,
  updateCategory,
} from "./repository.js";
import type {
  CategoryResponse,
  CreateCategoryInput,
  UpdateCategoryInput,
} from "./schemas.js";

function dateTime(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function toCategory(row: CategoryRow): CategoryResponse {
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: dateTime(row.deletedAt),
  };
}

function assertAdmin(actor: AuthUser): void {
  if (!isAdminRole(actor.role)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Only an admin can manage categories.",
    );
  }
}

export async function getCategories(
  query: ListQuery,
): Promise<Page<CategoryResponse>> {
  const result = await listCategories(query);

  return {
    items: result.items.map(toCategory),
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
  };
}

export async function getCategory(id: string): Promise<CategoryResponse> {
  const category = await findActiveCategory(id);

  if (!category) {
    throw new ApiError(404, "NOT_FOUND", "Category was not found.");
  }

  return toCategory(category);
}

export async function createCategory(
  actor: AuthUser,
  input: CreateCategoryInput,
): Promise<CategoryResponse> {
  assertAdmin(actor);

  const existing = await findActiveCategoryByName(input.name);
  if (existing) {
    throw new ApiError(
      409,
      "CONFLICT",
      "A category with that name already exists.",
    );
  }

  try {
    const created = await insertCategory({
      id: randomUUID(),
      name: input.name,
      sortOrder: input.sortOrder ?? 0,
    });
    return toCategory(created);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ApiError(
        409,
        "CONFLICT",
        "A category with that name already exists.",
      );
    }

    throw error;
  }
}

export async function editCategory(
  actor: AuthUser,
  id: string,
  input: UpdateCategoryInput,
): Promise<CategoryResponse> {
  assertAdmin(actor);

  const current = await findActiveCategory(id);
  if (!current) {
    throw new ApiError(404, "NOT_FOUND", "Category was not found.");
  }

  if (input.name) {
    const existing = await findActiveCategoryByName(input.name, id);
    if (existing) {
      throw new ApiError(
        409,
        "CONFLICT",
        "A category with that name already exists.",
      );
    }
  }

  try {
    const updated = await updateCategory(id, {
      ...input,
      updatedAt: new Date(),
    });

    if (!updated) {
      throw new ApiError(404, "NOT_FOUND", "Category was not found.");
    }

    return toCategory(updated);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ApiError(
        409,
        "CONFLICT",
        "A category with that name already exists.",
      );
    }

    throw error;
  }
}

export async function removeCategory(
  actor: AuthUser,
  id: string,
): Promise<{ id: string; deletedAt: string }> {
  assertAdmin(actor);

  const current = await findActiveCategory(id);
  if (!current) {
    throw new ApiError(404, "NOT_FOUND", "Category was not found.");
  }

  const deleted = await softDeleteCategory(id);

  if (deleted.status === "missing") {
    throw new ApiError(404, "NOT_FOUND", "Category was not found.");
  }

  if (deleted.status === "in_use") {
    throw new ApiError(409, "CONFLICT", "This category still has stores.");
  }

  return {
    id: deleted.row.id,
    deletedAt: deleted.row.deletedAt?.toISOString() ?? new Date().toISOString(),
  };
}
