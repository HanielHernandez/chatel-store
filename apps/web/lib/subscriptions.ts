import { apiRequest } from "@/lib/api";
import type { PageResult } from "@/lib/catalog";

export type SubscriptionStatus = "CURRENT" | "EXPIRING" | "EXPIRED" | "NONE";

export const subscriptionStatusLabels: Record<SubscriptionStatus, string> = {
  CURRENT: "Al día",
  EXPIRING: "Vence pronto",
  EXPIRED: "Vencido",
  NONE: "Sin plan",
};

export type OwnerSubscription = {
  owner: { id: string; name: string; email: string };
  plan: { id: string; name: string } | null;
  price: number | null;
  currency: string | null;
  startedAt: string | null;
  paidUntil: string | null;
  status: SubscriptionStatus;
  stores: { id: string; name: string; slug: string; status: string }[];
};

export type SubscriptionPayment = {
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

/** Store owners with their plan, soonest to expire first. Admins only. */
export function listSubscriptions(query: {
  page: number;
  pageSize: number;
  status?: SubscriptionStatus;
  q?: string;
}) {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  });
  if (query.status) {
    params.set("status", query.status);
  }
  if (query.q) {
    params.set("q", query.q);
  }
  return apiRequest<PageResult<OwnerSubscription>>(
    `/api/subscriptions?${params}`,
  );
}

export async function listPayments(
  userId: string,
): Promise<SubscriptionPayment[]> {
  return (
    await apiRequest<{ items: SubscriptionPayment[] }>(
      `/api/subscriptions/${encodeURIComponent(userId)}/payments`,
    )
  ).items;
}

/** Registers a bank transfer and extends the owner's plan. */
export function registerPayment(
  userId: string,
  input: {
    months: number;
    amount?: number;
    paymentReference: string;
    note?: string;
  },
) {
  return apiRequest<{
    payment: SubscriptionPayment;
    paidUntil: string;
    reactivated: string[];
  }>(`/api/subscriptions/${encodeURIComponent(userId)}/payments`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

const dateFormat = new Intl.DateTimeFormat("es-NI", {
  dateStyle: "medium",
  timeZone: "America/Managua",
});

export function formatDate(value: string): string {
  return dateFormat.format(new Date(value));
}

/** Whole days until `paidUntil`; negative once it passed. */
export function daysUntil(paidUntil: string, now: number = Date.now()): number {
  return Math.ceil((new Date(paidUntil).getTime() - now) / 86_400_000);
}
