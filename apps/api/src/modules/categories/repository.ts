import type { AnyColumn } from "drizzle-orm";
import {
  and,
  asc,
  count,
  desc,
  eq,
  isNull,
  ne,
  type SQL,
  sql,
} from "drizzle-orm";
import { db } from "../../db/client.js";
import { categories, stores } from "../../db/schema/catalog.js";
import type { ListQuery } from "../../http/list-query.js";

const sortColumns = {
  order: categories.sortOrder,
  name: categories.name,
  createdAt: categories.createdAt,
  updatedAt: categories.updatedAt,
} as const;

function ordered(column: AnyColumn, direction: ListQuery["order"]): SQL {
  return direction === "asc" ? asc(column) : desc(column);
}

export type CategoryRow = typeof categories.$inferSelect;

export async function listCategories(query: ListQuery): Promise<{
  items: CategoryRow[];
  total: number;
}> {
  const where = isNull(categories.deletedAt);
  const [rows, totals] = await Promise.all([
    db
      .select()
      .from(categories)
      .where(where)
      .orderBy(
        ordered(sortColumns[query.sort], query.order),
        asc(categories.id),
      )
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    db.select({ value: count() }).from(categories).where(where),
  ]);

  return {
    items: rows,
    total: Number(totals[0]?.value ?? 0),
  };
}

export async function findActiveCategory(
  id: string,
): Promise<CategoryRow | null> {
  const [row] = await db
    .select()
    .from(categories)
    .where(and(eq(categories.id, id), isNull(categories.deletedAt)))
    .limit(1);

  return row ?? null;
}

export async function findActiveCategoryByName(
  name: string,
  excludeId?: string,
): Promise<CategoryRow | null> {
  const filters = [
    isNull(categories.deletedAt),
    sql`lower(${categories.name}) = lower(${name})`,
  ];

  if (excludeId) {
    filters.push(ne(categories.id, excludeId));
  }

  const [row] = await db
    .select()
    .from(categories)
    .where(and(...filters))
    .limit(1);

  return row ?? null;
}

export async function insertCategory(values: {
  id: string;
  name: string;
  sortOrder: number;
}): Promise<CategoryRow> {
  const [row] = await db.insert(categories).values(values).returning();

  if (!row) {
    throw new Error("Category insert did not return a row.");
  }

  return row;
}

export async function updateCategory(
  id: string,
  values: Partial<Pick<CategoryRow, "name" | "sortOrder" | "updatedAt">>,
): Promise<CategoryRow | null> {
  const [row] = await db
    .update(categories)
    .set(values)
    .where(and(eq(categories.id, id), isNull(categories.deletedAt)))
    .returning();

  return row ?? null;
}

export async function softDeleteCategory(
  id: string,
): Promise<
  | { status: "deleted"; row: CategoryRow }
  | { status: "missing" }
  | { status: "in_use" }
> {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(categories)
      .where(and(eq(categories.id, id), isNull(categories.deletedAt)))
      .limit(1)
      .for("update");

    if (!current) {
      return { status: "missing" };
    }

    const [usage] = await tx
      .select({ value: count() })
      .from(stores)
      .where(and(eq(stores.categoryId, id), isNull(stores.deletedAt)));

    if (Number(usage?.value ?? 0) > 0) {
      return { status: "in_use" };
    }

    const now = new Date();
    const [row] = await tx
      .update(categories)
      .set({ deletedAt: now, updatedAt: now })
      .where(eq(categories.id, id))
      .returning();

    if (!row) {
      return { status: "missing" };
    }

    return { status: "deleted", row };
  });
}
