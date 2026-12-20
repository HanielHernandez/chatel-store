import { z } from "zod";

/**
 * The flags the code knows. Adding one: add its key here and a migration
 * that inserts its `feature_flag` row.
 */
export const featureFlagKeys = ["whatsapp"] as const;

export type FeatureFlagKey = (typeof featureFlagKeys)[number];

export const flagKeyParamSchema = z.object({
  key: z.enum(featureFlagKeys),
});

export const flagStoreParamSchema = z.object({
  key: z.enum(featureFlagKeys),
  storeId: z.string().trim().min(1).max(100),
});

export const storeIdParamSchema = z.object({
  storeId: z.string().trim().min(1).max(100),
});

export const updateFlagSchema = z.object({
  enabledForAll: z.boolean(),
});

export type FeatureFlagResponse = {
  key: FeatureFlagKey;
  name: string;
  description: string | null;
  enabledForAll: boolean;
  /** Stores with the flag on by themselves (besides `enabledForAll`). */
  storeCount: number;
  updatedAt: string;
};

export type FeatureFlagStoreResponse = {
  id: string;
  name: string;
  slug: string;
  status: string;
  enabledAt: string;
};

export type FeatureFlagDetailResponse = FeatureFlagResponse & {
  stores: FeatureFlagStoreResponse[];
};

/** The flags on for one store. */
export type StoreFeaturesResponse = {
  storeId: string;
  features: FeatureFlagKey[];
};
