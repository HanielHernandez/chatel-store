import { randomUUID } from "node:crypto";
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNull,
  type SQL,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "../../db/client.js";
import { user } from "../../db/schema/auth.js";
import { stores } from "../../db/schema/catalog.js";
import {
  ownerSubscriptions,
  plans,
  type SubscriptionNoticeKind,
  subscriptionNotices,
  subscriptionPayments,
} from "../../db/schema/plans.js";
import type { SubscriptionStatus } from "./schemas.js";

/** The public reason of a store suspended for an expired plan. */
export const paymentSuspensionReason = "El plan de la tienda venció.";

/** Days before the end of the paid time that count as "expiring". */
export const expiringDays = 7;

const ownerFilter = sql`(${user.role} = 'BUSINESS_OWNER' or ${ownerSubscriptions.userId} is not null)`;

const statusFilters = {
  CURRENT: sql`${ownerSubscriptions.paidUntil} > now() + make_interval(days => ${expiringDays})`,
  EXPIRING: sql`${ownerSubscriptions.paidUntil} > now() and ${ownerSubscriptions.paidUntil} <= now() + make_interval(days => ${expiringDays})`,
  EXPIRED: sql`${ownerSubscriptions.paidUntil} <= now()`,
  NONE: sql`${ownerSubscriptions.userId} is null`,
} satisfies Record<SubscriptionStatus, SQL>;

export type SubscriptionListRow = {
  userId: string;
  name: string;
  email: string;
  planId: string | null;
  planName: string | null;
  price: number | null;
  currency: string | null;
  startedAt: Date | null;
  paidUntil: Date | null;
};

/** Store owners with their subscription, soonest to expire first. */
export async function listOwnerSubscriptions(query: {
  page: number;
  pageSize: number;
  status?: SubscriptionStatus;
  q?: string;
}): Promise<{ items: SubscriptionListRow[]; total: number }> {
  const where = and(
    ownerFilter,
    query.status ? statusFilters[query.status] : undefined,
    query.q
      ? sql`(${user.email} ilike ${`%${query.q}%`} or ${user.name} ilike ${`%${query.q}%`} or exists (select 1 from store s where s.owner_user_id = ${user.id} and s.deleted_at is null and s.name ilike ${`%${query.q}%`}))`
      : undefined,
  );
  const base = db
    .select({
      userId: user.id,
      name: user.name,
      email: user.email,
      planId: ownerSubscriptions.planId,
      planName: plans.name,
      price: ownerSubscriptions.price,
      currency: ownerSubscriptions.currency,
      startedAt: ownerSubscriptions.startedAt,
      paidUntil: ownerSubscriptions.paidUntil,
    })
    .from(user)
    .leftJoin(ownerSubscriptions, eq(ownerSubscriptions.userId, user.id))
    .leftJoin(plans, eq(plans.id, ownerSubscriptions.planId));
  const [items, [totalRow]] = await Promise.all([
    base
      .where(where)
      .orderBy(
        sql`${ownerSubscriptions.paidUntil} asc nulls last`,
        asc(user.email),
      )
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    db
      .select({ total: count() })
      .from(user)
      .leftJoin(ownerSubscriptions, eq(ownerSubscriptions.userId, user.id))
      .where(where),
  ]);
  return { items, total: totalRow?.total ?? 0 };
}

export type OwnerStoreRow = {
  id: string;
  ownerUserId: string;
  name: string;
  slug: string;
  status: string;
};

/** The undeleted stores of these owners, oldest first. */
export async function listStoresOfOwners(
  ownerIds: string[],
): Promise<OwnerStoreRow[]> {
  if (ownerIds.length === 0) {
    return [];
  }
  return db
    .select({
      id: stores.id,
      ownerUserId: stores.ownerUserId,
      name: stores.name,
      slug: stores.slug,
      status: stores.status,
    })
    .from(stores)
    .where(and(inArray(stores.ownerUserId, ownerIds), isNull(stores.deletedAt)))
    .orderBy(asc(stores.createdAt));
}

export async function findOwnerAccount(
  userId: string,
): Promise<{ id: string; email: string; role: string | null } | null> {
  const [row] = await db
    .select({ id: user.id, email: user.email, role: user.role })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return row ?? null;
}

/**
 * Registers a payment of `months` months and moves `paid_until` forward:
 * from the current end when it hasn't passed, from now when it has (a late
 * payment doesn't pay for the time the store was suspended). Stores
 * suspended for the expired plan become active again. An owner without a
 * subscription gets one to `newPlan`.
 */
export async function recordPayment(input: {
  userId: string;
  months: number;
  amount: number | null;
  paymentReference: string;
  note: string | null;
  recordedByUserId: string;
  newPlan: { id: string; price: number; currency: string } | null;
}): Promise<{
  payment: typeof subscriptionPayments.$inferSelect;
  reactivated: string[];
} | null> {
  return db.transaction(async (tx) => {
    let [subscription] = await tx
      .select()
      .from(ownerSubscriptions)
      .where(eq(ownerSubscriptions.userId, input.userId))
      .for("update")
      .limit(1);
    if (!subscription) {
      if (!input.newPlan) {
        return null;
      }
      // Starts with nothing paid: the payment below pays from now.
      [subscription] = await tx
        .insert(ownerSubscriptions)
        .values({
          userId: input.userId,
          planId: input.newPlan.id,
          price: input.newPlan.price,
          currency: input.newPlan.currency,
          paymentReference: input.paymentReference,
          paidUntil: sql`now()`,
        })
        .returning();
      if (!subscription) {
        return null;
      }
    }

    const [start] = await tx
      .select({
        at: sql<string>`greatest(${ownerSubscriptions.paidUntil}, now())`,
      })
      .from(ownerSubscriptions)
      .where(eq(ownerSubscriptions.userId, input.userId));
    if (!start) {
      return null;
    }
    const periodStart = new Date(start.at);
    const [period] = await tx
      .update(ownerSubscriptions)
      .set({
        paidUntil: sql`${periodStart.toISOString()}::timestamptz + make_interval(months => ${input.months})`,
        updatedAt: new Date(),
      })
      .where(eq(ownerSubscriptions.userId, input.userId))
      .returning({ periodEnd: ownerSubscriptions.paidUntil });
    if (!period) {
      return null;
    }

    const [payment] = await tx
      .insert(subscriptionPayments)
      .values({
        id: randomUUID(),
        userId: input.userId,
        planId: subscription.planId,
        months: input.months,
        amount: input.amount ?? subscription.price * input.months,
        currency: subscription.currency,
        paymentReference: input.paymentReference,
        note: input.note,
        periodStart,
        periodEnd: period.periodEnd,
        recordedByUserId: input.recordedByUserId,
      })
      .returning();

    const reactivated = await tx
      .update(stores)
      .set({
        status: "ACTIVE",
        statusReason: null,
        suspendedForPayment: false,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(stores.ownerUserId, input.userId),
          eq(stores.status, "SUSPENDED"),
          eq(stores.suspendedForPayment, true),
          isNull(stores.deletedAt),
        ),
      )
      .returning({ name: stores.name });

    return payment
      ? { payment, reactivated: reactivated.map((row) => row.name) }
      : null;
  });
}

export type PaymentListRow = typeof subscriptionPayments.$inferSelect & {
  planName: string;
  recordedByEmail: string | null;
};

export async function listPayments(userId: string): Promise<PaymentListRow[]> {
  const recorder = alias(user, "recorder");
  const rows = await db
    .select({
      payment: subscriptionPayments,
      planName: plans.name,
      recordedByEmail: recorder.email,
    })
    .from(subscriptionPayments)
    .innerJoin(plans, eq(plans.id, subscriptionPayments.planId))
    .leftJoin(recorder, eq(recorder.id, subscriptionPayments.recordedByUserId))
    .where(eq(subscriptionPayments.userId, userId))
    .orderBy(desc(subscriptionPayments.createdAt))
    .limit(50);
  return rows.map((row) => ({
    ...row.payment,
    planName: row.planName,
    recordedByEmail: row.recordedByEmail,
  }));
}

export type DueSubscriptionRow = {
  userId: string;
  email: string;
  paidUntil: Date;
  planName: string;
  price: number;
  currency: string;
};

/** Subscriptions whose paid time ends before `until` (and after `from`). */
export async function listSubscriptionsEndingBefore(
  until: Date,
  from: Date | null,
): Promise<DueSubscriptionRow[]> {
  return db
    .select({
      userId: ownerSubscriptions.userId,
      email: user.email,
      paidUntil: ownerSubscriptions.paidUntil,
      planName: plans.name,
      price: ownerSubscriptions.price,
      currency: ownerSubscriptions.currency,
    })
    .from(ownerSubscriptions)
    .innerJoin(user, eq(user.id, ownerSubscriptions.userId))
    .innerJoin(plans, eq(plans.id, ownerSubscriptions.planId))
    .where(
      and(
        sql`${ownerSubscriptions.paidUntil} <= ${until.toISOString()}::timestamptz`,
        from
          ? sql`${ownerSubscriptions.paidUntil} > ${from.toISOString()}::timestamptz`
          : undefined,
      ),
    )
    .orderBy(asc(ownerSubscriptions.paidUntil));
}

/**
 * Records a notice for this `paid_until`. False when it was already
 * recorded, so each notice goes out once.
 */
export async function claimNotice(
  userId: string,
  kind: SubscriptionNoticeKind,
  paidUntil: Date,
): Promise<boolean> {
  const inserted = await db
    .insert(subscriptionNotices)
    .values({ userId, kind, paidUntil })
    .onConflictDoNothing()
    .returning({ userId: subscriptionNotices.userId });
  return inserted.length > 0;
}

/** Forgets a notice whose email failed, so the next run tries again. */
export async function releaseNotice(
  userId: string,
  kind: SubscriptionNoticeKind,
  paidUntil: Date,
): Promise<void> {
  await db
    .delete(subscriptionNotices)
    .where(
      and(
        eq(subscriptionNotices.userId, userId),
        eq(subscriptionNotices.kind, kind),
        eq(subscriptionNotices.paidUntil, paidUntil),
      ),
    );
}

/**
 * Suspends the owner's active stores for an expired plan, once per
 * `paid_until`. Returns null when it was already done for this period,
 * otherwise the names of the stores it suspended.
 */
export async function suspendForExpiredPlan(
  userId: string,
  paidUntil: Date,
): Promise<string[] | null> {
  return db.transaction(async (tx) => {
    const claimed = await tx
      .insert(subscriptionNotices)
      .values({ userId, kind: "SUSPENDED", paidUntil })
      .onConflictDoNothing()
      .returning({ userId: subscriptionNotices.userId });
    if (claimed.length === 0) {
      return null;
    }
    // Only if the plan is still expired: a payment may have just come in.
    const [still] = await tx
      .select({ userId: ownerSubscriptions.userId })
      .from(ownerSubscriptions)
      .where(
        and(
          eq(ownerSubscriptions.userId, userId),
          sql`${ownerSubscriptions.paidUntil} <= now()`,
        ),
      )
      .for("update")
      .limit(1);
    if (!still) {
      return [];
    }
    const suspended = await tx
      .update(stores)
      .set({
        status: "SUSPENDED",
        statusReason: paymentSuspensionReason,
        suspendedForPayment: true,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(stores.ownerUserId, userId),
          eq(stores.status, "ACTIVE"),
          isNull(stores.deletedAt),
        ),
      )
      .returning({ name: stores.name });
    return suspended.map((row) => row.name);
  });
}

/** True when the owner has a subscription and its paid time ended. */
export async function subscriptionExpired(userId: string): Promise<boolean> {
  const [row] = await db
    .select({ userId: ownerSubscriptions.userId })
    .from(ownerSubscriptions)
    .where(
      and(
        eq(ownerSubscriptions.userId, userId),
        sql`${ownerSubscriptions.paidUntil} <= now()`,
      ),
    )
    .limit(1);
  return Boolean(row);
}
