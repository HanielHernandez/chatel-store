import { randomUUID } from "node:crypto";
import { and, count, desc, eq, type SQL, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import { user } from "../../db/schema/auth.js";
import {
  ownerInvitations,
  ownerSubscriptions,
  plans,
  subscriptionPayments,
} from "../../db/schema/plans.js";

export type InvitationRow = typeof ownerInvitations.$inferSelect;

export async function insertInvitation(
  values: typeof ownerInvitations.$inferInsert,
): Promise<void> {
  await db.insert(ownerInvitations).values(values);
}

export async function deleteInvitation(id: string): Promise<void> {
  await db.delete(ownerInvitations).where(eq(ownerInvitations.id, id));
}

export async function setInvitationExpiry(
  id: string,
  expiresAt: Date,
): Promise<void> {
  await db
    .update(ownerInvitations)
    .set({ expiresAt })
    .where(eq(ownerInvitations.id, id));
}

export async function findInvitation(
  id: string,
): Promise<InvitationRow | null> {
  const [row] = await db
    .select()
    .from(ownerInvitations)
    .where(eq(ownerInvitations.id, id))
    .limit(1);
  return row ?? null;
}

/**
 * Marks the invitation accepted and gives the new owner its plan, together.
 * Without an invitation (a link sent before invitations were saved), the
 * owner gets `fallback`.
 */
export async function acceptInvitation(input: {
  invitationId: string | null;
  userId: string;
  fallback: { planId: string; price: number; currency: string } | null;
}): Promise<void> {
  await db.transaction(async (tx) => {
    let subscription: {
      planId: string;
      price: number;
      currency: string;
      paymentReference: string | null;
    } | null = input.fallback
      ? { ...input.fallback, paymentReference: null }
      : null;

    if (input.invitationId) {
      const [accepted] = await tx
        .update(ownerInvitations)
        .set({
          status: "ACCEPTED",
          acceptedAt: new Date(),
          acceptedUserId: input.userId,
        })
        .where(eq(ownerInvitations.id, input.invitationId))
        .returning();
      if (accepted) {
        subscription = {
          planId: accepted.planId,
          price: accepted.price,
          currency: accepted.currency,
          paymentReference: accepted.paymentReference,
        };
      }
    }

    if (subscription) {
      // The first month starts today; the invitation's receipt pays it.
      const [created] = await tx
        .insert(ownerSubscriptions)
        .values({ userId: input.userId, ...subscription })
        .onConflictDoNothing()
        .returning();
      if (created && subscription.paymentReference) {
        await tx.insert(subscriptionPayments).values({
          id: randomUUID(),
          userId: created.userId,
          planId: created.planId,
          months: 1,
          amount: created.price,
          currency: created.currency,
          paymentReference: subscription.paymentReference,
          periodStart: created.startedAt,
          periodEnd: created.paidUntil,
        });
      }
    }
  });
}

export type InvitationListRow = InvitationRow & {
  planName: string;
  invitedByEmail: string | null;
};

const invitationStatus = {
  PENDING: and(
    eq(ownerInvitations.status, "PENDING"),
    sql`${ownerInvitations.expiresAt} > now()`,
  ),
  EXPIRED: and(
    eq(ownerInvitations.status, "PENDING"),
    sql`${ownerInvitations.expiresAt} <= now()`,
  ),
  ACCEPTED: eq(ownerInvitations.status, "ACCEPTED"),
} satisfies Record<string, SQL | undefined>;

export async function listInvitations(query: {
  page: number;
  pageSize: number;
  status?: keyof typeof invitationStatus;
  q?: string;
}): Promise<{ items: InvitationListRow[]; total: number }> {
  const where = and(
    query.status ? invitationStatus[query.status] : undefined,
    query.q
      ? sql`(${ownerInvitations.email} ilike ${`%${query.q}%`} or ${ownerInvitations.paymentReference} ilike ${`%${query.q}%`})`
      : undefined,
  );
  const [items, totals] = await Promise.all([
    db
      .select({
        invitation: ownerInvitations,
        planName: plans.name,
        invitedByEmail: user.email,
      })
      .from(ownerInvitations)
      .innerJoin(plans, eq(ownerInvitations.planId, plans.id))
      .leftJoin(user, eq(ownerInvitations.invitedByUserId, user.id))
      .where(where)
      .orderBy(desc(ownerInvitations.createdAt), desc(ownerInvitations.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    db.select({ total: count() }).from(ownerInvitations).where(where),
  ]);
  return {
    items: items.map((row) => ({
      ...row.invitation,
      planName: row.planName,
      invitedByEmail: row.invitedByEmail,
    })),
    total: totals[0]?.total ?? 0,
  };
}
