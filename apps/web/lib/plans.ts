import { apiRequest } from "@/lib/api";

export type PlanLimits = {
  maxProducts: number | null;
  maxImagesPerProduct: number | null;
  maxVariantsPerProduct: number | null;
  maxStorageBytes: number | null;
  maxImportsPerMonth: number | null;
};

export type Plan = {
  id: string;
  name: string;
  price: number;
  /** The launch price new invitations get, when there is one. */
  discountPrice: number | null;
  currency: string;
  limits: PlanLimits;
};

export type StoreUsage = {
  plan: Plan;
  /** What the owner pays per month; null without a subscription. */
  price: number | null;
  /** When the time paid for ends; null without a subscription. */
  paidUntil?: string | null;
  usage: {
    products: number;
    storageBytes: number;
    importsThisMonth: number;
    /** The most photos one product has. */
    mostImagesOnAProduct: number;
    /** The most variants one product has. */
    mostVariantsOnAProduct: number;
  };
};

/** The plans offered when inviting an owner. Admins only. */
export async function listPlans(): Promise<Plan[]> {
  return (await apiRequest<{ items: Plan[] }>("/api/plans")).items;
}

/** A store's plan, its limits, and how much of them it uses. */
export function getStoreUsage(storeId: string) {
  return apiRequest<StoreUsage>(`/api/stores/${storeId}/plan-usage`);
}

export function formatMoney(amount: number, currency: string): string {
  const symbol = currency === "USD" ? "US$" : "C$";
  return `${symbol}${amount.toLocaleString("es-NI", { maximumFractionDigits: 2 })}`;
}

export function formatBytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) {
    const gb = mb / 1024;
    return `${gb.toLocaleString("es-NI", { maximumFractionDigits: 1 })} GB`;
  }
  return `${mb.toLocaleString("es-NI", { maximumFractionDigits: mb < 10 ? 1 : 0 })} MB`;
}

/** True when `used` reached a limit; never with an unlimited (null) one. */
export function atLimit(used: number, limit: number | null): boolean {
  return limit !== null && used >= limit;
}
