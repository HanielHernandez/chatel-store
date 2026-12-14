import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import { products, stores } from "../../db/schema/catalog.js";
import { orders } from "../../db/schema/orders.js";
import { storeDailyStats, storeVisitorSeen } from "../../db/schema/stats.js";

/**
 * Whether a view of this store, or of this product of it, counts: the store
 * is public (active, not deleted) and the product is one of its public ones.
 */
export async function isPublicPage(
  storeId: string,
  productId: string | undefined,
): Promise<boolean> {
  if (productId) {
    const [row] = await db
      .select({ id: products.id })
      .from(products)
      .innerJoin(stores, eq(products.storeId, stores.id))
      .where(
        and(
          eq(products.id, productId),
          eq(products.storeId, storeId),
          eq(products.status, "ACTIVE"),
          sql`${products.deletedAt} is null`,
          eq(stores.status, "ACTIVE"),
          sql`${stores.deletedAt} is null`,
        ),
      )
      .limit(1);
    return row !== undefined;
  }
  const [row] = await db
    .select({ id: stores.id })
    .from(stores)
    .where(
      and(
        eq(stores.id, storeId),
        eq(stores.status, "ACTIVE"),
        sql`${stores.deletedAt} is null`,
      ),
    )
    .limit(1);
  return row !== undefined;
}

/**
 * Adds one view to the store's row for the day, and one visitor when this
 * visitor key is new that day. One statement, one round trip.
 */
export async function addView(values: {
  storeId: string;
  day: string;
  visitor: string;
  product: boolean;
}): Promise<void> {
  const storeViews = values.product ? 0 : 1;
  const productViews = values.product ? 1 : 0;
  await db.execute(sql`
    with seen as (
      insert into ${storeVisitorSeen} (day, visitor)
      values (${values.day}, ${values.visitor})
      on conflict do nothing
      returning 1
    )
    insert into ${storeDailyStats}
      (store_id, day, store_views, product_views, visitors)
    values (
      ${values.storeId}, ${values.day}, ${storeViews}, ${productViews},
      (select count(*)::int from seen)
    )
    on conflict (store_id, day) do update set
      store_views = ${storeDailyStats.storeViews} + excluded.store_views,
      product_views = ${storeDailyStats.productViews} + excluded.product_views,
      visitors = ${storeDailyStats.visitors} + excluded.visitors
  `);
}

/** Deletes visitor keys of days before `day`; they are only for dedupe. */
export async function deleteSeenBefore(day: string): Promise<number> {
  const rows = await db
    .delete(storeVisitorSeen)
    .where(sql`${storeVisitorSeen.day} < ${day}`)
    .returning({ day: storeVisitorSeen.day });
  return rows.length;
}

export async function listDailyViews(storeId: string, from: string) {
  return db
    .select({
      day: storeDailyStats.day,
      storeViews: storeDailyStats.storeViews,
      productViews: storeDailyStats.productViews,
      visitors: storeDailyStats.visitors,
    })
    .from(storeDailyStats)
    .where(
      and(eq(storeDailyStats.storeId, storeId), gte(storeDailyStats.day, from)),
    );
}

/** The store's orders since the start of `from` in Nicaragua, per day. */
export async function listDailyOrders(storeId: string, from: string) {
  const day = sql<string>`to_char(${orders.createdAt} at time zone 'America/Managua', 'YYYY-MM-DD')`;
  return db
    .select({ day, total: sql<number>`count(*)::int` })
    .from(orders)
    .where(
      and(
        eq(orders.storeId, storeId),
        sql`${orders.createdAt} >= (${from}::date::timestamp at time zone 'America/Managua')`,
      ),
    )
    .groupBy(day);
}

/** Completed orders since `from`, counted and summed per currency. */
export async function listCompletedSales(storeId: string, from: string) {
  return db
    .select({
      currency: orders.currency,
      count: sql<number>`count(*)::int`,
      total: sql<string>`sum(${orders.total})`,
    })
    .from(orders)
    .where(
      and(
        eq(orders.storeId, storeId),
        eq(orders.status, "completed"),
        sql`${orders.createdAt} >= (${from}::date::timestamp at time zone 'America/Managua')`,
      ),
    )
    .groupBy(orders.currency)
    .orderBy(orders.currency);
}
