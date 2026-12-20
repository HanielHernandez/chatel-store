import { apiRequest } from "@/lib/api";

/** The flags the API knows. */
export type FeatureFlagKey = "whatsapp";

export type FeatureFlag = {
  key: FeatureFlagKey;
  name: string;
  description: string | null;
  /** On for every store. */
  enabledForAll: boolean;
  /** Stores with the flag on by themselves. */
  storeCount: number;
  updatedAt: string;
};

export type FeatureFlagStore = {
  id: string;
  name: string;
  slug: string;
  status: string;
  enabledAt: string;
};

export type FeatureFlagDetail = FeatureFlag & { stores: FeatureFlagStore[] };

export type StoreFeatures = { storeId: string; features: FeatureFlagKey[] };

const base = "/api/feature-flags";

export function listFeatureFlags(): Promise<FeatureFlag[]> {
  return apiRequest<FeatureFlag[]>(base);
}

export function getFeatureFlag(
  key: FeatureFlagKey,
): Promise<FeatureFlagDetail> {
  return apiRequest<FeatureFlagDetail>(`${base}/${key}`);
}

export function setFeatureFlagForAll(
  key: FeatureFlagKey,
  enabledForAll: boolean,
): Promise<FeatureFlagDetail> {
  return apiRequest<FeatureFlagDetail>(`${base}/${key}`, {
    method: "PATCH",
    body: JSON.stringify({ enabledForAll }),
  });
}

export function setFeatureFlagForStore(
  key: FeatureFlagKey,
  storeId: string,
  enabled: boolean,
): Promise<FeatureFlagDetail> {
  return apiRequest<FeatureFlagDetail>(
    `${base}/${key}/stores/${encodeURIComponent(storeId)}`,
    { method: enabled ? "PUT" : "DELETE" },
  );
}

/** The flags on for each of the signed-in owner's stores. */
export function getMyFeatures(): Promise<StoreFeatures[]> {
  return apiRequest<StoreFeatures[]>(`${base}/mine`);
}

/** The flags on for one store (its owner or an admin). */
export function getStoreFeatures(storeId: string): Promise<StoreFeatures> {
  return apiRequest<StoreFeatures>(
    `${base}/stores/${encodeURIComponent(storeId)}`,
  );
}
