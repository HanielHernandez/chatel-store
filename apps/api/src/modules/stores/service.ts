import { randomUUID } from "node:crypto";
import { auth } from "../../auth/auth.js";
import { isBusinessOwnerRole, ROLES } from "../../auth/roles.js";
import type { AuthUser } from "../../auth/session.js";
import { isUniqueViolation } from "../../db/postgres.js";
import { ApiError } from "../../http/errors.js";
import type { Page } from "../../http/list-query.js";
import { sendStoreAccountEmail } from "../../services/email/store-account.js";
import { findActiveCategory } from "../categories/repository.js";
import {
  canAssignStoreOwner,
  canCreateStore,
  canManageStore,
} from "./access.js";
import { randomPassword } from "./password.js";
import {
  deleteStore,
  deleteUser,
  findActiveStore,
  findActiveStoreBySlug,
  findUserAccount,
  findUserByEmail,
  hasPricesInOtherCurrency,
  insertStore,
  listStores,
  listStoresByOwner,
  type StoreRow,
  slugExists,
  softDeleteStore,
  updateStore,
  userExists,
} from "./repository.js";
import type {
  CreateStoreInput,
  ListStoresQuery,
  OwnerStoreInput,
  StoreResponse,
  UpdateStoreInput,
} from "./schemas.js";
import { slugify } from "./slug.js";

function dateTime(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function toStore(row: StoreRow): StoreResponse {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    logoUrl: row.logoUrl,
    coverImageUrl: row.coverImageUrl,
    phone: row.phone,
    whatsapp: row.whatsapp,
    email: row.email,
    address: row.address,
    latitude: row.latitude,
    longitude: row.longitude,
    openingHours: row.openingHours,
    currency: row.currency,
    status: row.status,
    avgRating: row.avgRating,
    reviewCount: row.reviewCount,
    categoryId: row.categoryId,
    category: {
      id: row.categoryId,
      name: row.categoryName,
    },
    ownerUserId: row.ownerUserId,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: dateTime(row.deletedAt),
  };
}

async function requireCategory(id: string): Promise<void> {
  const category = await findActiveCategory(id);

  if (!category) {
    throw new ApiError(404, "NOT_FOUND", "Category was not found.");
  }
}

async function requireOwner(id: string): Promise<void> {
  if (!(await userExists(id))) {
    throw new ApiError(404, "NOT_FOUND", "Store owner was not found.");
  }
}

async function requireStore(id: string): Promise<StoreRow> {
  const store = await findActiveStore(id);

  if (!store) {
    throw new ApiError(404, "NOT_FOUND", "Store was not found.");
  }

  return store;
}

export async function getOwnedStores(
  actor: AuthUser,
): Promise<StoreResponse[]> {
  const rows = await listStoresByOwner(actor.id);
  return rows.map(toStore);
}

export async function getStores(
  query: ListStoresQuery,
): Promise<Page<StoreResponse>> {
  const result = await listStores(query);

  return {
    items: result.items.map(toStore),
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
  };
}

export async function getStore(id: string): Promise<StoreResponse> {
  return toStore(await requireStore(id));
}

export async function getStoreBySlug(slug: string): Promise<StoreResponse> {
  const store = await findActiveStoreBySlug(slug);

  if (!store) {
    throw new ApiError(404, "NOT_FOUND", "Store was not found.");
  }

  return toStore(store);
}

async function availableSlug(source: string, excludeId?: string) {
  const base = slugify(source).slice(0, 170);
  let candidate = base;
  let suffix = 2;

  while (await slugExists(candidate, excludeId)) {
    const ending = `-${suffix}`;
    candidate = `${base.slice(0, 180 - ending.length)}${ending}`;
    suffix += 1;
    if (suffix > 100) {
      return `${base.slice(0, 171)}-${randomUUID().slice(0, 8)}`;
    }
  }

  return candidate;
}

async function ownerForStoreEmail(email: string, storeName: string) {
  const existing = await findUserByEmail(email);
  if (existing) {
    return { id: existing.id, created: false, password: null };
  }

  const password = randomPassword();
  const created = await auth.api.createUser({
    body: {
      email,
      password,
      name: storeName,
      role: ROLES.BUSINESS_OWNER,
    },
  });
  const context = await auth.$context;
  await context.internalAdapter.updateUser(created.user.id, {
    emailVerified: true,
  });

  return { id: created.user.id, created: true, password };
}

export async function createStore(
  actor: AuthUser,
  input: CreateStoreInput,
): Promise<StoreResponse> {
  if (!canCreateStore(actor)) {
    throw new ApiError(403, "FORBIDDEN", "You cannot create this store.");
  }

  await requireCategory(input.categoryId);
  const email = input.email.trim().toLowerCase();
  const owner = await ownerForStoreEmail(email, input.name);
  const id = randomUUID();

  try {
    await insertStore({
      id,
      name: input.name,
      slug: await availableSlug(input.slug ?? input.name),
      description: input.description ?? null,
      logoUrl: input.logoUrl ?? null,
      coverImageUrl: input.coverImageUrl ?? null,
      phone: input.phone ?? null,
      whatsapp: input.whatsapp ?? null,
      email,
      address: input.address ?? null,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      openingHours: input.openingHours ?? null,
      currency: input.currency ?? "NIO",
      status: input.status ?? "DRAFT",
      categoryId: input.categoryId,
      ownerUserId: owner.id,
      sortOrder: input.sortOrder ?? 0,
    });
  } catch (error) {
    if (owner.created) {
      await deleteUser(owner.id);
    }
    if (isUniqueViolation(error)) {
      throw new ApiError(409, "CONFLICT", "Ya existe una tienda con ese slug.");
    }
    throw error;
  }

  if (owner.created && owner.password) {
    try {
      await sendStoreAccountEmail({
        to: email,
        storeName: input.name,
        password: owner.password,
      });
    } catch (error) {
      await deleteStore(id);
      await deleteUser(owner.id);
      throw error;
    }
  }

  return toStore(await requireStore(id));
}

export async function createOwnerStore(
  actor: AuthUser,
  input: OwnerStoreInput,
): Promise<StoreResponse> {
  if (!isBusinessOwnerRole(actor.role)) {
    throw new ApiError(403, "FORBIDDEN", "You cannot create this store.");
  }

  const account = await findUserAccount(actor.id);
  if (!account) {
    throw new ApiError(403, "FORBIDDEN", "You cannot create this store.");
  }

  await requireCategory(input.categoryId);
  const context = await auth.$context;
  await context.internalAdapter.updateUser(actor.id, { name: input.name });

  const id = randomUUID();
  try {
    await insertStore({
      id,
      name: input.name,
      slug: await availableSlug(input.name),
      description: input.description,
      logoUrl: input.logoUrl ?? null,
      coverImageUrl: input.coverImageUrl ?? null,
      phone: input.phone ?? null,
      whatsapp: null,
      email: (input.email ?? account.email).trim().toLowerCase(),
      address: input.address ?? null,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      openingHours: null,
      currency: input.currency ?? "NIO",
      status: "DRAFT",
      categoryId: input.categoryId,
      ownerUserId: actor.id,
      sortOrder: 0,
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ApiError(409, "CONFLICT", "Ya existe una tienda con ese slug.");
    }
    throw error;
  }

  return toStore(await requireStore(id));
}

export async function editStore(
  actor: AuthUser,
  id: string,
  input: UpdateStoreInput,
): Promise<StoreResponse> {
  const current = await requireStore(id);

  if (!canManageStore(actor, current.ownerUserId)) {
    throw new ApiError(403, "FORBIDDEN", "You cannot change this store.");
  }

  if (
    input.ownerUserId !== undefined &&
    input.ownerUserId !== current.ownerUserId
  ) {
    if (!canAssignStoreOwner(actor)) {
      throw new ApiError(
        403,
        "FORBIDDEN",
        "Only an admin can assign the store owner.",
      );
    }

    await requireOwner(input.ownerUserId);
  }

  if (input.categoryId) {
    await requireCategory(input.categoryId);
  }

  if (
    input.currency !== undefined &&
    input.currency !== current.currency &&
    (await hasPricesInOtherCurrency(id, input.currency))
  ) {
    throw new ApiError(
      409,
      "CURRENCY_LOCKED",
      "La tienda tiene productos con precio en otra moneda.",
      {
        fieldErrors: {
          currency: [
            "Ya tenés productos con precio en la moneda actual. Cambiá esos precios o quitalos antes de cambiar la moneda.",
          ],
        },
      },
    );
  }

  if (input.slug && (await slugExists(input.slug, id))) {
    throw new ApiError(409, "CONFLICT", "Ya existe una tienda con ese slug.");
  }

  const saved = await updateStore(id, {
    ...input,
    updatedAt: new Date(),
  });

  if (!saved) {
    throw new ApiError(404, "NOT_FOUND", "Store was not found.");
  }

  return toStore(await requireStore(id));
}

export async function removeStore(
  actor: AuthUser,
  id: string,
): Promise<{ id: string; deletedAt: string }> {
  const current = await requireStore(id);

  if (!canManageStore(actor, current.ownerUserId)) {
    throw new ApiError(403, "FORBIDDEN", "You cannot change this store.");
  }

  const deletedAt = await softDeleteStore(id);

  if (!deletedAt) {
    throw new ApiError(404, "NOT_FOUND", "Store was not found.");
  }

  return {
    id,
    deletedAt: deletedAt.toISOString(),
  };
}
