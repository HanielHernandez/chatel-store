import { isAdminRole, isBusinessOwnerRole } from "../../auth/roles.js";
import type { AuthUser } from "../../auth/session.js";
import { ApiError } from "../../http/errors.js";
import type { Page } from "../../http/list-query.js";
import {
  sendExpiryReminderEmail,
  sendPaymentReceivedEmail,
  sendStoresSuspendedEmail,
} from "../../services/email/subscription.js";
import { findDefaultPlan } from "../plans/repository.js";
import { currentPrice } from "../plans/service.js";
import {
  claimNotice,
  type DueSubscriptionRow,
  expiringDays,
  findOwnerAccount,
  listOwnerSubscriptions,
  listPayments,
  listStoresOfOwners,
  listSubscriptionsEndingBefore,
  recordPayment,
  releaseNotice,
  type SubscriptionListRow,
  suspendForExpiredPlan,
} from "./repository.js";
import type {
  ListSubscriptionsQuery,
  PaymentResponse,
  RegisterPaymentInput,
  SubscriptionResponse,
  SubscriptionStatus,
} from "./schemas.js";

const day = 24 * 60 * 60 * 1000;

function requireAdmin(actor: AuthUser): void {
  if (!isAdminRole(actor.role)) {
    throw new ApiError(403, "FORBIDDEN", "You cannot manage subscriptions.");
  }
}

export function subscriptionStatus(
  paidUntil: Date | null,
  now: Date = new Date(),
): SubscriptionStatus {
  if (!paidUntil) {
    return "NONE";
  }
  if (paidUntil.getTime() <= now.getTime()) {
    return "EXPIRED";
  }
  if (paidUntil.getTime() <= now.getTime() + expiringDays * day) {
    return "EXPIRING";
  }
  return "CURRENT";
}

/** The calendar date in Nicaragua, as YYYY-MM-DD. */
function managuaDate(date: Date): string {
  return date.toLocaleDateString("en-CA", { timeZone: "America/Managua" });
}

/**
 * Calendar days from `now` to `paidUntil` in Nicaragua: 1 when it ends
 * tomorrow, 0 when it ends today.
 */
export function daysLeft(paidUntil: Date, now: Date): number {
  return Math.round(
    (Date.parse(managuaDate(paidUntil)) - Date.parse(managuaDate(now))) / day,
  );
}

function toSubscription(
  row: SubscriptionListRow,
  stores: SubscriptionResponse["stores"],
): SubscriptionResponse {
  return {
    owner: { id: row.userId, name: row.name, email: row.email },
    plan:
      row.planId && row.planName
        ? { id: row.planId, name: row.planName }
        : null,
    price: row.price,
    currency: row.currency,
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    paidUntil: row.paidUntil ? row.paidUntil.toISOString() : null,
    status: subscriptionStatus(row.paidUntil),
    stores,
  };
}

/** Store owners and their subscriptions, soonest to expire first. Admins. */
export async function listSubscriptions(
  actor: AuthUser,
  query: ListSubscriptionsQuery,
): Promise<Page<SubscriptionResponse>> {
  requireAdmin(actor);
  const result = await listOwnerSubscriptions(query);
  const stores = await listStoresOfOwners(
    result.items.map((row) => row.userId),
  );
  return {
    items: result.items.map((row) =>
      toSubscription(
        row,
        stores
          .filter((store) => store.ownerUserId === row.userId)
          .map(({ id, name, slug, status }) => ({ id, name, slug, status })),
      ),
    ),
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
  };
}

/** An owner's payments, newest first. Admins only. */
export async function getPayments(
  actor: AuthUser,
  userId: string,
): Promise<PaymentResponse[]> {
  requireAdmin(actor);
  const rows = await listPayments(userId);
  return rows.map((row) => ({
    id: row.id,
    plan: { id: row.planId, name: row.planName },
    months: row.months,
    amount: row.amount,
    currency: row.currency,
    paymentReference: row.paymentReference,
    note: row.note,
    periodStart: row.periodStart.toISOString(),
    periodEnd: row.periodEnd.toISOString(),
    recordedBy: row.recordedByEmail,
    createdAt: row.createdAt.toISOString(),
  }));
}

/**
 * Registers a bank transfer an owner made: extends the paid time by
 * `months` and reactivates the stores suspended for an expired plan. The
 * owner gets an email with the new date.
 */
export async function registerPayment(
  actor: AuthUser,
  userId: string,
  input: RegisterPaymentInput,
): Promise<{
  payment: PaymentResponse;
  paidUntil: string;
  reactivated: string[];
}> {
  requireAdmin(actor);
  const owner = await findOwnerAccount(userId);
  if (!owner || isAdminRole(owner.role)) {
    throw new ApiError(404, "NOT_FOUND", "Store owner was not found.");
  }
  const fallback = await findDefaultPlan();
  const result = await recordPayment({
    userId,
    months: input.months,
    amount: input.amount ?? null,
    paymentReference: input.paymentReference,
    note: input.note ? input.note : null,
    recordedByUserId: actor.id,
    newPlan:
      fallback && isBusinessOwnerRole(owner.role)
        ? {
            id: fallback.id,
            price: currentPrice(fallback),
            currency: fallback.currency,
          }
        : null,
  });
  if (!result) {
    throw new ApiError(
      409,
      "NO_PLAN",
      "Esta cuenta no tiene plan y no hay un plan predeterminado.",
    );
  }
  const { payment, reactivated } = result;

  await sendPaymentReceivedEmail({
    to: owner.email,
    months: payment.months,
    amount: payment.amount,
    currency: payment.currency,
    paidUntil: payment.periodEnd,
    reactivatedStoreNames: reactivated,
  });

  const [listed] = await getPayments(actor, userId);
  return {
    payment: listed as PaymentResponse,
    paidUntil: payment.periodEnd.toISOString(),
    reactivated,
  };
}

export type SubscriptionCheckResult = {
  reminders: number;
  suspendedOwners: number;
  suspendedStores: number;
};

async function storeNamesOf(userId: string): Promise<string[]> {
  return (await listStoresOfOwners([userId]))
    .filter((store) => store.status !== "CLOSED")
    .map((store) => store.name);
}

async function remind(row: DueSubscriptionRow, now: Date): Promise<boolean> {
  const left = daysLeft(row.paidUntil, now);
  if (left > expiringDays) {
    return false;
  }
  const kind = left <= 1 ? "EXPIRES_IN_1_DAY" : "EXPIRES_IN_7_DAYS";
  if (!(await claimNotice(row.userId, kind, row.paidUntil))) {
    return false;
  }
  const sent = await sendExpiryReminderEmail({
    to: row.email,
    daysLeft: Math.max(left, 0),
    paidUntil: row.paidUntil,
    storeNames: await storeNamesOf(row.userId),
    planName: row.planName,
    price: row.price,
    currency: row.currency,
  });
  if (!sent) {
    // Try again on the next run.
    await releaseNotice(row.userId, kind, row.paidUntil);
  }
  return sent;
}

/**
 * The daily subscription run: reminds owners whose plan ends within 7 days
 * (7 days and 1 day before), and suspends the active stores of owners
 * whose plan ended, emailing them. Each notice goes out once per period,
 * so running it more often is harmless.
 */
export async function runSubscriptionChecks(
  now: Date = new Date(),
): Promise<SubscriptionCheckResult> {
  const result: SubscriptionCheckResult = {
    reminders: 0,
    suspendedOwners: 0,
    suspendedStores: 0,
  };

  // One extra day so the 7-day reminder is found on its calendar day.
  const ending = await listSubscriptionsEndingBefore(
    new Date(now.getTime() + (expiringDays + 1) * day),
    now,
  );
  for (const row of ending) {
    try {
      if (await remind(row, now)) {
        result.reminders += 1;
      }
    } catch (error) {
      console.error(
        `Subscription reminder failed for ${row.userId}:`,
        error instanceof Error ? error.message : "unknown error",
      );
    }
  }

  const expired = await listSubscriptionsEndingBefore(now, null);
  for (const row of expired) {
    try {
      const suspended = await suspendForExpiredPlan(row.userId, row.paidUntil);
      if (!suspended || suspended.length === 0) {
        continue;
      }
      result.suspendedOwners += 1;
      result.suspendedStores += suspended.length;
      await sendStoresSuspendedEmail({
        to: row.email,
        storeNames: suspended,
        cause: { kind: "payment", paidUntil: row.paidUntil },
      });
    } catch (error) {
      console.error(
        `Subscription suspension failed for ${row.userId}:`,
        error instanceof Error ? error.message : "unknown error",
      );
    }
  }

  return result;
}
