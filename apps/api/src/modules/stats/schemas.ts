import { z } from "zod";

/** A page view the web app reports: the store's page or one of its products. */
export const recordViewSchema = z.strictObject({
  storeId: z.uuid(),
  productId: z.uuid().optional(),
});

export type RecordViewInput = z.infer<typeof recordViewSchema>;

export const statsPeriods = [7, 30, 90] as const;

export const storeStatsQuerySchema = z.object({
  days: z.coerce
    .number()
    .int()
    .refine((value) => (statsPeriods as readonly number[]).includes(value), {
      message: "Use 7, 30 or 90.",
    })
    .default(30),
});

export type StoreStatsQuery = z.infer<typeof storeStatsQuerySchema>;

/** One day of a store, in Nicaragua time. */
export type StoreStatsDay = {
  /** YYYY-MM-DD. */
  date: string;
  storeViews: number;
  productViews: number;
  visitors: number;
  orders: number;
};

export type StoreStatsResponse = {
  storeId: string;
  days: number;
  from: string;
  to: string;
  /** Every day of the period, oldest first, with zeros on quiet days. */
  daily: StoreStatsDay[];
  totals: {
    storeViews: number;
    productViews: number;
    /** Sum of each day's visitors: someone who came on two days counts twice. */
    visitors: number;
    orders: number;
    completedOrders: number;
    /** Totals of completed orders, one per currency. */
    sales: { currency: string; total: number }[];
  };
};
