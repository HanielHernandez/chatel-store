import { and, asc, count, eq, inArray, isNull } from "drizzle-orm";
import { isAdminRole } from "../../auth/roles.js";
import type { AuthUser } from "../../auth/session.js";
import { db } from "../../db/client.js";
import { stores } from "../../db/schema/catalog.js";
import { featureFlags, storeFeatureFlags } from "../../db/schema/features.js";
import { ApiError } from "../../http/errors.js";
import { canManageStore } from "../stores/access.js";
import {
  type FeatureFlagDetailResponse,
  type FeatureFlagKey,
  type FeatureFlagResponse,
  featureFlagKeys,
  type StoreFeaturesResponse,
} from "./schemas.js";

type FlagRow = typeof featureFlags.$inferSelect;

const knownKeys = new Set<string>(featureFlagKeys);

function isKnownKey(key: string): key is FeatureFlagKey {
  return knownKeys.has(key);
}

function requireAdmin(actor: AuthUser): void {
  if (!isAdminRole(actor.role)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Solo un administrador puede cambiar las funciones.",
    );
  }
}

// ---------------------------------------------------------------------------
// Checks used by other modules
// ---------------------------------------------------------------------------

/** Whether `key` is on for the store: for every store, or for this one. */
export async function isFeatureEnabled(
  key: FeatureFlagKey,
  storeId: string,
): Promise<boolean> {
  const [row] = await db
    .select({
      enabledForAll: featureFlags.enabledForAll,
      storeId: storeFeatureFlags.storeId,
    })
    .from(featureFlags)
    .leftJoin(
      storeFeatureFlags,
      and(
        eq(storeFeatureFlags.flagKey, featureFlags.key),
        eq(storeFeatureFlags.storeId, storeId),
      ),
    )
    .where(eq(featureFlags.key, key))
    .limit(1);
  return Boolean(row && (row.enabledForAll || row.storeId));
}

/** The flags on for each store, in one query pair. */
export async function enabledFeaturesByStore(
  storeIds: readonly string[],
): Promise<Map<string, FeatureFlagKey[]>> {
  const result = new Map<string, FeatureFlagKey[]>(
    storeIds.map((id) => [id, []]),
  );
  if (storeIds.length === 0) return result;
  const [flags, perStore] = await Promise.all([
    db
      .select({
        key: featureFlags.key,
        enabledForAll: featureFlags.enabledForAll,
      })
      .from(featureFlags),
    db
      .select()
      .from(storeFeatureFlags)
      .where(inArray(storeFeatureFlags.storeId, [...storeIds])),
  ]);
  const onForAll = flags
    .filter((flag) => flag.enabledForAll)
    .map((flag) => flag.key);
  for (const storeId of storeIds) {
    const keys = new Set<string>(onForAll);
    for (const row of perStore) {
      if (row.storeId === storeId) keys.add(row.flagKey);
    }
    result.set(
      storeId,
      featureFlagKeys.filter((key) => keys.has(key) && isKnownKey(key)),
    );
  }
  return result;
}

/**
 * Throws 403 FEATURE_DISABLED for a store owner whose store doesn't have
 * the module. Admins always pass, so they can prepare a store before
 * turning the module on.
 */
export async function requireFeature(
  actor: AuthUser,
  key: FeatureFlagKey,
  storeId: string,
): Promise<void> {
  if (isAdminRole(actor.role)) return;
  if (!(await isFeatureEnabled(key, storeId))) {
    throw new ApiError(
      403,
      "FEATURE_DISABLED",
      "Esta función no está habilitada para tu tienda.",
      { feature: key },
    );
  }
}

// ---------------------------------------------------------------------------
// Admin endpoints
// ---------------------------------------------------------------------------

function toFlag(row: FlagRow, storeCount: number): FeatureFlagResponse {
  return {
    key: row.key as FeatureFlagKey,
    name: row.name,
    description: row.description,
    enabledForAll: row.enabledForAll,
    storeCount,
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function flagRow(key: FeatureFlagKey): Promise<FlagRow> {
  const [row] = await db
    .select()
    .from(featureFlags)
    .where(eq(featureFlags.key, key))
    .limit(1);
  if (!row) throw new ApiError(404, "NOT_FOUND", "Feature flag not found.");
  return row;
}

export async function listFeatureFlags(
  actor: AuthUser,
): Promise<FeatureFlagResponse[]> {
  requireAdmin(actor);
  const [rows, counts] = await Promise.all([
    db.select().from(featureFlags).orderBy(asc(featureFlags.name)),
    db
      .select({ key: storeFeatureFlags.flagKey, total: count() })
      .from(storeFeatureFlags)
      .innerJoin(stores, eq(stores.id, storeFeatureFlags.storeId))
      .where(isNull(stores.deletedAt))
      .groupBy(storeFeatureFlags.flagKey),
  ]);
  const countOf = new Map(counts.map((row) => [row.key, row.total]));
  return rows
    .filter((row) => isKnownKey(row.key))
    .map((row) => toFlag(row, countOf.get(row.key) ?? 0));
}

export async function getFeatureFlag(
  actor: AuthUser,
  key: FeatureFlagKey,
): Promise<FeatureFlagDetailResponse> {
  requireAdmin(actor);
  const row = await flagRow(key);
  const storeRows = await db
    .select({
      id: stores.id,
      name: stores.name,
      slug: stores.slug,
      status: stores.status,
      enabledAt: storeFeatureFlags.createdAt,
    })
    .from(storeFeatureFlags)
    .innerJoin(stores, eq(stores.id, storeFeatureFlags.storeId))
    .where(and(eq(storeFeatureFlags.flagKey, key), isNull(stores.deletedAt)))
    .orderBy(asc(stores.name));
  return {
    ...toFlag(row, storeRows.length),
    stores: storeRows.map((store) => ({
      ...store,
      enabledAt: store.enabledAt.toISOString(),
    })),
  };
}

/** Turns the flag on or off for every store. The store list is kept. */
export async function setFlagForAll(
  actor: AuthUser,
  key: FeatureFlagKey,
  enabledForAll: boolean,
): Promise<FeatureFlagDetailResponse> {
  requireAdmin(actor);
  await flagRow(key);
  await db
    .update(featureFlags)
    .set({ enabledForAll, updatedByUserId: actor.id })
    .where(eq(featureFlags.key, key));
  return getFeatureFlag(actor, key);
}

/** Turns the flag on or off for one store. */
export async function setFlagForStore(
  actor: AuthUser,
  key: FeatureFlagKey,
  storeId: string,
  enabled: boolean,
): Promise<FeatureFlagDetailResponse> {
  requireAdmin(actor);
  await flagRow(key);
  if (enabled) {
    const [store] = await db
      .select({ id: stores.id })
      .from(stores)
      .where(and(eq(stores.id, storeId), isNull(stores.deletedAt)))
      .limit(1);
    if (!store) throw new ApiError(404, "NOT_FOUND", "Store not found.");
    await db
      .insert(storeFeatureFlags)
      .values({ flagKey: key, storeId, createdByUserId: actor.id })
      .onConflictDoNothing();
  } else {
    await db
      .delete(storeFeatureFlags)
      .where(
        and(
          eq(storeFeatureFlags.flagKey, key),
          eq(storeFeatureFlags.storeId, storeId),
        ),
      );
  }
  return getFeatureFlag(actor, key);
}

// ---------------------------------------------------------------------------
// What a store can use (owners and admins)
// ---------------------------------------------------------------------------

export async function getStoreFeatures(
  actor: AuthUser,
  storeId: string,
): Promise<StoreFeaturesResponse> {
  const [store] = await db
    .select({ id: stores.id, ownerUserId: stores.ownerUserId })
    .from(stores)
    .where(and(eq(stores.id, storeId), isNull(stores.deletedAt)))
    .limit(1);
  if (!store || !canManageStore(actor, store.ownerUserId ?? "")) {
    throw new ApiError(404, "NOT_FOUND", "Store not found.");
  }
  const features = await enabledFeaturesByStore([storeId]);
  return { storeId, features: features.get(storeId) ?? [] };
}

/** The flags on for each of the signed-in owner's stores. */
export async function getMyFeatures(
  actor: AuthUser,
): Promise<StoreFeaturesResponse[]> {
  const owned = await db
    .select({ id: stores.id })
    .from(stores)
    .where(and(eq(stores.ownerUserId, actor.id), isNull(stores.deletedAt)))
    .orderBy(asc(stores.createdAt));
  const ids = owned.map((store) => store.id);
  const features = await enabledFeaturesByStore(ids);
  return ids.map((storeId) => ({
    storeId,
    features: features.get(storeId) ?? [],
  }));
}
