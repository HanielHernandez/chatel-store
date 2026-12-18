import { randomUUID } from "node:crypto";
import { auth } from "../../auth/auth.js";
import { isAdminRole, isBusinessOwnerRole, ROLES } from "../../auth/roles.js";
import type { AuthUser } from "../../auth/session.js";
import { isUniqueViolation } from "../../db/postgres.js";
import { ApiError } from "../../http/errors.js";
import type { Page } from "../../http/list-query.js";
import { sendStoreAccountEmail } from "../../services/email/store-account.js";
import { sendStoresSuspendedEmail } from "../../services/email/subscription.js";
import { findActiveCategory } from "../categories/repository.js";
import { uploadedImagesAllowed } from "../files/service.js";
import { listOwnerStoreIds } from "../plans/repository.js";
import { subscriptionExpired } from "../subscriptions/repository.js";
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
  hasSellableProduct,
  insertStore,
  listDirectoryCities,
  listDirectoryStores,
  listStores,
  listStoresByOwner,
  publishDraftStore,
  type StoreRow,
  slugExists,
  softDeleteStore,
  updateStore,
  userExists,
} from "./repository.js";
import type {
  CreateStoreInput,
  DirectoryCityResponse,
  DirectoryStoreResponse,
  ListStoresQuery,
  OwnerStoreInput,
  StoreDirectoryQuery,
  StoreResponse,
  StoreStatusInput,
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
    city: row.city,
    latitude: row.latitude,
    longitude: row.longitude,
    openingHours: row.openingHours,
    currency: row.currency,
    acceptsCash: row.acceptsCash,
    acceptsTransfer: row.acceptsTransfer,
    transferBanks: row.transferBanks,
    deliveryFee: row.deliveryFee,
    status: row.status,
    statusReason: row.statusReason,
    suspendedForPayment: row.suspendedForPayment,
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

/**
 * A store as `actor` may see it. Only active stores are public: a suspended
 * one answers with its reason, and any other looks like it doesn't exist.
 * Its owner and admins always see it.
 */
function visibleStore(store: StoreRow, actor: AuthUser | null): StoreResponse {
  if (
    store.status === "ACTIVE" ||
    (actor && canManageStore(actor, store.ownerUserId))
  ) {
    return toStore(store);
  }
  if (store.status === "SUSPENDED") {
    throw new ApiError(403, "STORE_SUSPENDED", "Esta tienda fue suspendida.", {
      name: store.name,
      // The public isn't told that the owner's plan expired.
      reason: store.suspendedForPayment ? null : store.statusReason,
    });
  }
  throw new ApiError(404, "NOT_FOUND", "Store was not found.");
}

export async function getStores(
  actor: AuthUser | null,
  query: ListStoresQuery,
): Promise<Page<StoreResponse>> {
  const result = await listStores(
    actor && isAdminRole(actor.role) ? query : { ...query, status: "ACTIVE" },
  );

  return {
    items: result.items.map(toStore),
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
  };
}

export async function getStore(
  actor: AuthUser | null,
  id: string,
): Promise<StoreResponse> {
  return visibleStore(await requireStore(id), actor);
}

/** The public store directory, with the cities buyers can filter by. */
export async function getStoreDirectory(
  query: StoreDirectoryQuery,
): Promise<Page<DirectoryStoreResponse> & { cities: DirectoryCityResponse[] }> {
  const [result, cities] = await Promise.all([
    listDirectoryStores(query),
    listDirectoryCities(),
  ]);
  return {
    items: result.items.map(
      ({ categoryId, categoryName, distanceKm, ...store }) => ({
        ...store,
        category: { id: categoryId, name: categoryName },
        // To 100 m: the map point of a store is not more precise than that.
        distanceKm:
          distanceKm == null ? null : Math.round(distanceKm * 10) / 10,
      }),
    ),
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
    cities,
  };
}

/** The public store page: what anyone sees, signed in or not. */
export async function getStoreBySlug(slug: string): Promise<StoreResponse> {
  const store = await findActiveStoreBySlug(slug);

  if (!store) {
    throw new ApiError(404, "NOT_FOUND", "Store was not found.");
  }

  return visibleStore(store, null);
}

/**
 * Changes whether a store is public. Its owner can only publish a draft, and
 * only once it has an active product with a price and while their plan is
 * paid; admins activate and suspend any store. The owner gets an email when
 * an admin suspends their store.
 */
export async function setStoreStatus(
  actor: AuthUser,
  id: string,
  input: StoreStatusInput,
): Promise<StoreResponse> {
  if (!isAdminRole(actor.role)) {
    const current = await requireStore(id);
    if (
      actor.id !== current.ownerUserId ||
      input.status !== "ACTIVE" ||
      (current.status !== "ACTIVE" && current.status !== "DRAFT")
    ) {
      throw new ApiError(
        403,
        "FORBIDDEN",
        "You cannot change this store's status.",
      );
    }
    if (
      current.status === "DRAFT" &&
      (await subscriptionExpired(current.ownerUserId))
    ) {
      throw new ApiError(
        409,
        "SUBSCRIPTION_EXPIRED",
        "Tu plan venció. Renovalo para publicar tu tienda.",
      );
    }
    if (current.status === "DRAFT" && !(await publishDraftStore(id))) {
      if (!(await hasSellableProduct(id))) {
        throw new ApiError(
          409,
          "STORE_HAS_NO_PRODUCTS",
          "Para publicar tu tienda necesitás al menos un producto activo con precio.",
        );
      }
      // It stopped being a draft in the meantime (for example, suspended).
      throw new ApiError(
        403,
        "FORBIDDEN",
        "You cannot change this store's status.",
      );
    }
    return toStore(await requireStore(id));
  }

  const before = await requireStore(id);
  // An admin's decision replaces a suspension for an expired plan.
  const saved = await updateStore(id, {
    status: input.status,
    statusReason: input.status === "SUSPENDED" ? input.reason : null,
    suspendedForPayment: false,
    updatedAt: new Date(),
  });
  if (!saved) {
    throw new ApiError(404, "NOT_FOUND", "Store was not found.");
  }

  const after = await requireStore(id);
  if (
    input.status === "SUSPENDED" &&
    (before.status !== "SUSPENDED" ||
      before.suspendedForPayment ||
      before.statusReason !== input.reason)
  ) {
    const owner = await findUserAccount(after.ownerUserId);
    if (owner) {
      await sendStoresSuspendedEmail({
        to: owner.email,
        storeNames: [after.name],
        cause: { kind: "admin", reason: input.reason },
      });
    }
  }
  return toStore(after);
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

/**
 * A logo or cover must come from our store image upload, of this store or
 * uploaded for it by the actor. Images the store already has pass.
 */
async function checkStoreImages(
  actor: AuthUser,
  storeId: string | null,
  input: { logoUrl?: string | null; coverImageUrl?: string | null },
  current?: { logoUrl: string | null; coverImageUrl: string | null },
): Promise<void> {
  const fieldErrors: Record<string, string[]> = {};
  const message = "Subí la imagen desde el formulario de la tienda.";
  const [logoAllowed, coverAllowed] = await Promise.all([
    uploadedImagesAllowed(actor, {
      urls: [input.logoUrl],
      kind: "logo",
      storeId,
      saved: [current?.logoUrl ?? null],
    }),
    uploadedImagesAllowed(actor, {
      urls: [input.coverImageUrl],
      kind: "cover",
      storeId,
      saved: [current?.coverImageUrl ?? null],
    }),
  ]);
  if (!logoAllowed) {
    fieldErrors.logoUrl = [message];
  }
  if (!coverAllowed) {
    fieldErrors.coverImageUrl = [message];
  }
  if (Object.keys(fieldErrors).length > 0) {
    throw new ApiError(400, "VALIDATION_ERROR", "Request validation failed", {
      formErrors: [],
      fieldErrors,
    });
  }
}

export async function createStore(
  actor: AuthUser,
  input: CreateStoreInput,
): Promise<StoreResponse> {
  if (!canCreateStore(actor)) {
    throw new ApiError(403, "FORBIDDEN", "You cannot create this store.");
  }

  await requireCategory(input.categoryId);
  await checkStoreImages(actor, null, input);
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
      city: input.city ?? null,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      openingHours: input.openingHours ?? null,
      currency: input.currency ?? "NIO",
      status: isAdminRole(actor.role) ? (input.status ?? "DRAFT") : "DRAFT",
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

  // An owner creates their own store once, from onboarding or later from the
  // dashboard; any other store comes from an admin.
  if ((await listOwnerStoreIds(actor.id)).length > 0) {
    throw new ApiError(409, "CONFLICT", "Ya tenés una tienda.");
  }

  await requireCategory(input.categoryId);
  await checkStoreImages(actor, null, input);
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
      whatsapp: input.whatsapp ?? null,
      email: (input.email ?? account.email).trim().toLowerCase(),
      address: input.address ?? null,
      city: input.city ?? null,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      openingHours: input.openingHours ?? null,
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

  await checkStoreImages(actor, id, input, current);

  if (input.slug && (await slugExists(input.slug, id))) {
    throw new ApiError(409, "CONFLICT", "Ya existe una tienda con ese slug.");
  }

  if (
    !(input.acceptsCash ?? current.acceptsCash) &&
    !(input.acceptsTransfer ?? current.acceptsTransfer)
  ) {
    throw new ApiError(
      400,
      "PAYMENT_METHOD_REQUIRED",
      "La tienda necesita al menos un método de pago.",
    );
  }

  const saved = await updateStore(id, {
    // A fee in the old currency means nothing in the new one.
    ...(input.currency !== undefined && input.currency !== current.currency
      ? { deliveryFee: 0 }
      : {}),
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
