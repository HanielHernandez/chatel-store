import { apiRequest } from "@/lib/api";

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

/**
 * Tells the API a public store or product page was opened, so the store's
 * owner sees it in Estadísticas. Fire and forget: it sends no cookies and a
 * failure is ignored.
 */
export function recordView(view: { storeId: string; productId?: string }) {
  void fetch(`${apiUrl}/api/stats/views`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(view),
    credentials: "omit",
    keepalive: true,
  }).catch(() => {});
}

export const statsPeriods = [7, 30, 90] as const;
export type StatsPeriod = (typeof statsPeriods)[number];

export type StoreStatsDay = {
  /** YYYY-MM-DD, in Nicaragua. */
  date: string;
  storeViews: number;
  productViews: number;
  visitors: number;
  orders: number;
};

export type StoreStats = {
  storeId: string;
  days: number;
  from: string;
  to: string;
  daily: StoreStatsDay[];
  totals: {
    storeViews: number;
    productViews: number;
    visitors: number;
    orders: number;
    completedOrders: number;
    sales: { currency: string; total: number }[];
  };
};

/** A store's visits and orders per day for the last `days` days. */
export function getStoreStats(storeId: string, days: StatsPeriod) {
  return apiRequest<StoreStats>(
    `/api/stores/${encodeURIComponent(storeId)}/stats?days=${days}`,
  );
}
