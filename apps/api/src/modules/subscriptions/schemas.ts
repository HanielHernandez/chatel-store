import { z } from "zod";

export const subscriptionStatuses = [
  "CURRENT",
  "EXPIRING",
  "EXPIRED",
  "NONE",
] as const;

/**
 * CURRENT: paid for more than 7 days. EXPIRING: ends within 7 days.
 * EXPIRED: the time paid for ended. NONE: an owner without a plan.
 */
export type SubscriptionStatus = (typeof subscriptionStatuses)[number];

export const listSubscriptionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(subscriptionStatuses).optional(),
  q: z.string().trim().max(200).optional(),
});

export type ListSubscriptionsQuery = z.infer<
  typeof listSubscriptionsQuerySchema
>;

export const ownerParamSchema = z.object({
  userId: z.string().trim().min(1).max(100),
});

export const registerPaymentSchema = z.object({
  months: z.coerce.number().int().min(1).max(24),
  /** What was transferred. Defaults to the monthly price times `months`. */
  amount: z.coerce.number().min(0).max(1_000_000).optional(),
  paymentReference: z
    .string()
    .trim()
    .min(1, "Escribí el número del comprobante de pago.")
    .max(100),
  note: z.string().trim().max(300).optional(),
});

export type RegisterPaymentInput = z.infer<typeof registerPaymentSchema>;

export type SubscriptionResponse = {
  owner: { id: string; name: string; email: string };
  /** Null for an owner without a subscription. */
  plan: { id: string; name: string } | null;
  price: number | null;
  currency: string | null;
  startedAt: string | null;
  paidUntil: string | null;
  status: SubscriptionStatus;
  stores: { id: string; name: string; slug: string; status: string }[];
};

export type PaymentResponse = {
  id: string;
  plan: { id: string; name: string };
  months: number;
  amount: number;
  currency: string;
  paymentReference: string | null;
  note: string | null;
  periodStart: string;
  periodEnd: string;
  recordedBy: string | null;
  createdAt: string;
};
