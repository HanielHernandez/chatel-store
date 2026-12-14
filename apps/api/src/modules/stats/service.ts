import { createHmac } from "node:crypto";
import type { AuthUser } from "../../auth/session.js";
import { env } from "../../config/env.js";
import { ApiError } from "../../http/errors.js";
import { canManageStore } from "../stores/access.js";
import { findActiveStore } from "../stores/repository.js";
import {
  addView,
  deleteSeenBefore,
  isPublicPage,
  listCompletedSales,
  listDailyOrders,
  listDailyViews,
} from "./repository.js";
import type {
  RecordViewInput,
  StoreStatsDay,
  StoreStatsQuery,
  StoreStatsResponse,
} from "./schemas.js";

const dayMs = 24 * 60 * 60 * 1000;

/** The date (YYYY-MM-DD) in Nicaragua, `offset` days from `now`. */
export function managuaDay(now: Date, offset = 0): string {
  return new Date(now.getTime() + offset * dayMs).toLocaleDateString("en-CA", {
    timeZone: "America/Managua",
  });
}

/** Browsers of search engines, link previews and scripts: not visitors. */
const botPattern =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|headless|lighthouse|curl|wget|python|node-fetch|axios/i;

export function isBot(userAgent: string): boolean {
  return userAgent.trim() === "" || botPattern.test(userAgent);
}

/**
 * The key a visitor counts under for one store on one day: a keyed hash of
 * the day, the store, the IP and the browser, cut to 32 hex characters.
 * Without the server's secret it can't be linked back to the IP, and the
 * same person gets unrelated keys on other days and other stores.
 */
export function visitorKey(
  day: string,
  storeId: string,
  ip: string,
  userAgent: string,
): string {
  return createHmac("sha256", env.BETTER_AUTH_SECRET)
    .update(`store-visit\n${day}\n${storeId}\n${ip}\n${userAgent}`)
    .digest("hex")
    .slice(0, 32);
}

/**
 * Counts a view of a public store page or product page. Views of pages
 * that aren't public, and of bots, are ignored without an error, so the
 * caller can fire and forget.
 */
export async function recordView(
  input: RecordViewInput,
  visitor: { ip: string; userAgent: string },
  now = new Date(),
): Promise<{ counted: boolean }> {
  if (isBot(visitor.userAgent)) {
    return { counted: false };
  }
  if (!(await isPublicPage(input.storeId, input.productId))) {
    return { counted: false };
  }
  const day = managuaDay(now);
  await addView({
    storeId: input.storeId,
    day,
    visitor: visitorKey(day, input.storeId, visitor.ip, visitor.userAgent),
    product: input.productId !== undefined,
  });
  return { counted: true };
}

/** Forgets the visitor keys of days before yesterday. For the daily cron. */
export async function pruneVisitorKeys(now = new Date()): Promise<number> {
  return deleteSeenBefore(managuaDay(now, -1));
}

/**
 * A store's visits and orders for the last `days` days in Nicaragua, today
 * included, for its owner or an admin.
 */
export async function getStoreStats(
  actor: AuthUser,
  storeId: string,
  query: StoreStatsQuery,
  now = new Date(),
): Promise<StoreStatsResponse> {
  const store = await findActiveStore(storeId);
  if (!store || !canManageStore(actor, store.ownerUserId)) {
    throw new ApiError(404, "NOT_FOUND", "Store was not found.");
  }
  const from = managuaDay(now, -(query.days - 1));
  const to = managuaDay(now);
  const [views, orders, sales] = await Promise.all([
    listDailyViews(store.id, from),
    listDailyOrders(store.id, from),
    listCompletedSales(store.id, from),
  ]);

  const byDay = new Map<string, StoreStatsDay>();
  for (let offset = -(query.days - 1); offset <= 0; offset++) {
    const date = managuaDay(now, offset);
    byDay.set(date, {
      date,
      storeViews: 0,
      productViews: 0,
      visitors: 0,
      orders: 0,
    });
  }
  for (const row of views) {
    const day = byDay.get(row.day);
    if (day) {
      day.storeViews = row.storeViews;
      day.productViews = row.productViews;
      day.visitors = row.visitors;
    }
  }
  for (const row of orders) {
    const day = byDay.get(row.day);
    if (day) {
      day.orders = row.total;
    }
  }

  const daily = [...byDay.values()];
  const sum = (pick: (day: StoreStatsDay) => number) =>
    daily.reduce((total, day) => total + pick(day), 0);
  return {
    storeId: store.id,
    days: query.days,
    from,
    to,
    daily,
    totals: {
      storeViews: sum((day) => day.storeViews),
      productViews: sum((day) => day.productViews),
      visitors: sum((day) => day.visitors),
      orders: sum((day) => day.orders),
      completedOrders: sales.reduce((total, row) => total + row.count, 0),
      sales: sales.map((row) => ({
        currency: row.currency,
        total: Number(row.total),
      })),
    },
  };
}
