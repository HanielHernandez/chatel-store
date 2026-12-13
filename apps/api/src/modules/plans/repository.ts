import { and, asc, count, eq, isNull, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import { products, stores } from "../../db/schema/catalog.js";
import { importJobs } from "../../db/schema/imports.js";
import {
  ownerSubscriptions,
  plans,
  storeUploads,
} from "../../db/schema/plans.js";

export type PlanRow = typeof plans.$inferSelect;
export type SubscriptionRow = typeof ownerSubscriptions.$inferSelect;

/** Plans offered when inviting an owner, in display order. */
export async function listActivePlans(): Promise<PlanRow[]> {
  return db
    .select()
    .from(plans)
    .where(eq(plans.active, true))
    .orderBy(asc(plans.sortOrder), asc(plans.name));
}

export async function findPlan(id: string): Promise<PlanRow | null> {
  const [row] = await db.select().from(plans).where(eq(plans.id, id)).limit(1);
  return row ?? null;
}

export async function findDefaultPlan(): Promise<PlanRow | null> {
  const [row] = await db
    .select()
    .from(plans)
    .where(eq(plans.isDefault, true))
    .limit(1);
  return row ?? null;
}

export async function findSubscription(
  userId: string,
): Promise<{ subscription: SubscriptionRow; plan: PlanRow } | null> {
  const [row] = await db
    .select({ subscription: ownerSubscriptions, plan: plans })
    .from(ownerSubscriptions)
    .innerJoin(plans, eq(ownerSubscriptions.planId, plans.id))
    .where(eq(ownerSubscriptions.userId, userId))
    .limit(1);
  return row ?? null;
}

/** Products a store has, drafts and archived included; deleted ones not. */
export async function countStoreProducts(storeId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(products)
    .where(and(eq(products.storeId, storeId), isNull(products.deletedAt)));
  return row?.total ?? 0;
}

/** Imports a store started this calendar month, in Nicaragua time. */
export async function countStoreImportsThisMonth(
  storeId: string,
): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(importJobs)
    .where(
      and(
        eq(importJobs.storeId, storeId),
        sql`${importJobs.createdAt} >= (date_trunc('month', now() at time zone 'America/Managua') at time zone 'America/Managua')`,
      ),
    );
  return row?.total ?? 0;
}

/**
 * Bytes of product photos a store is using: photos of its undeleted
 * products, plus photos uploaded in the last day that are not saved on a
 * product yet (a form still open). Photos of deleted products, or removed
 * from a product, stop counting.
 */
export async function storeStorageBytes(storeId: string): Promise<number> {
  const result = await db.execute<{ total: string | null }>(sql`
    select coalesce(sum(u.bytes), 0)::bigint as total
    from ${storeUploads} u
    where u.store_id = ${storeId}
      and (
        u.created_at > now() - interval '1 day'
        or exists (
          select 1
          from product_image pi
          join product p on p.id = pi.product_id
          where pi.url = u.url and p.store_id = u.store_id and p.deleted_at is null
        )
      )
  `);
  return Number(result.rows[0]?.total ?? 0);
}

export async function recordStoreUpload(values: {
  key: string;
  url: string;
  storeId: string;
  bytes: number;
  uploadedByUserId: string;
}): Promise<void> {
  await db.insert(storeUploads).values(values).onConflictDoNothing();
}

/** The ids of an owner's undeleted stores, oldest first. */
export async function listOwnerStoreIds(userId: string): Promise<string[]> {
  const rows = await db
    .select({ id: stores.id })
    .from(stores)
    .where(and(eq(stores.ownerUserId, userId), isNull(stores.deletedAt)))
    .orderBy(asc(stores.createdAt));
  return rows.map((row) => row.id);
}

/**
 * The most photos and the most variants any one of a store's undeleted
 * products has, to compare with the per-product limits.
 */
export async function largestProductLists(
  storeId: string,
): Promise<{ images: number; variants: number }> {
  const result = await db.execute<{ images: number; variants: number }>(sql`
    select
      coalesce((
        select max(n) from (
          select count(*)::int as n
          from product_image pi
          join product p on p.id = pi.product_id
          where p.store_id = ${storeId} and p.deleted_at is null
          group by pi.product_id
        ) i
      ), 0) as images,
      coalesce((
        select max(n) from (
          select count(*)::int as n
          from product_variant pv
          join product p on p.id = pv.product_id
          where p.store_id = ${storeId} and p.deleted_at is null
          group by pv.product_id
        ) v
      ), 0) as variants
  `);
  const row = result.rows[0];
  return {
    images: Number(row?.images ?? 0),
    variants: Number(row?.variants ?? 0),
  };
}
