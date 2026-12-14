import type { AnyColumn, SQL } from "drizzle-orm";
import {
  and,
  asc,
  count,
  desc,
  eq,
  isNotNull,
  isNull,
  ne,
  sql,
} from "drizzle-orm";
import { db } from "../../db/client.js";
import { user } from "../../db/schema/auth.js";
import type {
  Currency,
  OpeningHours,
  StoreStatus,
} from "../../db/schema/catalog.js";
import { categories, products, stores } from "../../db/schema/catalog.js";
import type { ListQuery } from "../../http/list-query.js";
import { linkStoreFiles } from "../files/repository.js";
import type { ListStoresQuery, StoreDirectoryQuery } from "./schemas.js";

const sortColumns = {
  order: stores.sortOrder,
  name: stores.name,
  createdAt: stores.createdAt,
  updatedAt: stores.updatedAt,
} as const;

function ordered(column: AnyColumn, direction: ListQuery["order"]): SQL {
  return direction === "asc" ? asc(column) : desc(column);
}

export type StoreRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  coverImageUrl: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string;
  address: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  openingHours: OpeningHours | null;
  currency: Currency;
  acceptsCash: boolean;
  acceptsTransfer: boolean;
  transferBanks: string[];
  deliveryFee: number;
  status: StoreStatus;
  statusReason: string | null;
  suspendedForPayment: boolean;
  avgRating: number | null;
  reviewCount: number;
  categoryId: string;
  categoryName: string;
  ownerUserId: string;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
};

const selection = {
  id: stores.id,
  name: stores.name,
  slug: stores.slug,
  description: stores.description,
  logoUrl: stores.logoUrl,
  coverImageUrl: stores.coverImageUrl,
  phone: stores.phone,
  whatsapp: stores.whatsapp,
  email: stores.email,
  address: stores.address,
  city: stores.city,
  latitude: stores.latitude,
  longitude: stores.longitude,
  openingHours: stores.openingHours,
  currency: stores.currency,
  acceptsCash: stores.acceptsCash,
  acceptsTransfer: stores.acceptsTransfer,
  transferBanks: stores.transferBanks,
  deliveryFee: stores.deliveryFee,
  status: stores.status,
  statusReason: stores.statusReason,
  suspendedForPayment: stores.suspendedForPayment,
  avgRating: stores.avgRating,
  reviewCount: stores.reviewCount,
  categoryId: stores.categoryId,
  categoryName: categories.name,
  ownerUserId: stores.ownerUserId,
  sortOrder: stores.sortOrder,
  createdAt: stores.createdAt,
  updatedAt: stores.updatedAt,
  deletedAt: stores.deletedAt,
};

function storeFilters(categoryId?: string, status?: StoreStatus) {
  const filters = [isNull(stores.deletedAt)];

  if (status) {
    filters.push(eq(stores.status, status));
  }

  if (categoryId) {
    filters.push(eq(stores.categoryId, categoryId));
  }

  return and(...filters);
}

export async function listStores(query: ListStoresQuery): Promise<{
  items: StoreRow[];
  total: number;
}> {
  const where = storeFilters(query.categoryId, query.status);
  const [rows, totals] = await Promise.all([
    db
      .select(selection)
      .from(stores)
      .innerJoin(categories, eq(stores.categoryId, categories.id))
      .where(where)
      .orderBy(ordered(sortColumns[query.sort], query.order), asc(stores.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    db.select({ value: count() }).from(stores).where(where),
  ]);

  return {
    items: rows,
    total: Number(totals[0]?.value ?? 0),
  };
}

/** Active stores anyone can find in the directory, best reviewed first. */
/** Great-circle distance in km from the given point to the store's map point. */
function distanceFrom(lat: number, lng: number): SQL<number> {
  return sql<number>`(6371 * 2 * asin(least(1, sqrt(
    power(sin(radians(${stores.latitude} - ${lat}) / 2), 2) +
    cos(radians(${lat})) * cos(radians(${stores.latitude})) *
    power(sin(radians(${stores.longitude} - ${lng}) / 2), 2)
  ))))`.mapWith(Number);
}

function directoryFilters(query: StoreDirectoryQuery) {
  const filters: SQL[] = [
    eq(stores.status, "ACTIVE"),
    isNull(stores.deletedAt),
  ];
  if (query.lat !== undefined && query.lng !== undefined) {
    filters.push(isNotNull(stores.latitude), isNotNull(stores.longitude));
    if (query.radiusKm !== undefined) {
      filters.push(
        sql`${distanceFrom(query.lat, query.lng)} <= ${query.radiusKm}`,
      );
    }
  }
  if (query.city) {
    filters.push(sql`lower(${stores.city}) = lower(${query.city})`);
  }
  if (query.categoryId) {
    filters.push(eq(stores.categoryId, query.categoryId));
  }
  if (query.q) {
    const pattern = `%${query.q.replace(/[\\%_]/g, "\\$&")}%`;
    // unaccent is installed by the search migration: "cafe" finds "Café".
    filters.push(sql`unaccent(${stores.name}) ilike unaccent(${pattern})`);
  }
  return and(...filters);
}

export async function listDirectoryStores(query: StoreDirectoryQuery): Promise<{
  items: DirectoryStoreRow[];
  total: number;
}> {
  const where = directoryFilters(query);
  const near =
    query.lat !== undefined && query.lng !== undefined
      ? distanceFrom(query.lat, query.lng)
      : null;
  const [rows, totals] = await Promise.all([
    db
      .select({
        id: stores.id,
        name: stores.name,
        slug: stores.slug,
        description: stores.description,
        logoUrl: stores.logoUrl,
        city: stores.city,
        avgRating: stores.avgRating,
        reviewCount: stores.reviewCount,
        categoryId: stores.categoryId,
        categoryName: categories.name,
        distanceKm: near ?? sql<null>`null`,
      })
      .from(stores)
      .innerJoin(categories, eq(stores.categoryId, categories.id))
      .where(where)
      .orderBy(
        ...(near ? [asc(near)] : []),
        sql`${stores.avgRating} desc nulls last`,
        desc(stores.reviewCount),
        asc(stores.name),
        asc(stores.id),
      )
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    db.select({ value: count() }).from(stores).where(where),
  ]);

  return { items: rows, total: Number(totals[0]?.value ?? 0) };
}

export type DirectoryStoreRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  city: string | null;
  avgRating: number | null;
  reviewCount: number;
  categoryId: string;
  categoryName: string;
  distanceKm: number | null;
};

/**
 * The cities that have at least one active store, with how many. Spellings
 * that differ only in case are counted together, under the most used one.
 */
export async function listDirectoryCities(): Promise<
  { name: string; storeCount: number }[]
> {
  const rows = await db.execute<{ name: string; store_count: string }>(sql`
    select mode() within group (order by ${stores.city}) as name,
      count(*) as store_count
    from ${stores}
    where ${stores.status} = 'ACTIVE'
      and ${stores.deletedAt} is null
      and ${stores.city} is not null
    group by lower(${stores.city})
    order by name
  `);
  return rows.rows.map((row) => ({
    name: row.name,
    storeCount: Number(row.store_count),
  }));
}

export async function listStoresByOwner(
  ownerUserId: string,
): Promise<StoreRow[]> {
  return db
    .select(selection)
    .from(stores)
    .innerJoin(categories, eq(stores.categoryId, categories.id))
    .where(and(eq(stores.ownerUserId, ownerUserId), isNull(stores.deletedAt)))
    .orderBy(asc(stores.name), asc(stores.id));
}

export async function findActiveStore(id: string): Promise<StoreRow | null> {
  const [row] = await db
    .select(selection)
    .from(stores)
    .innerJoin(categories, eq(stores.categoryId, categories.id))
    .where(and(eq(stores.id, id), isNull(stores.deletedAt)))
    .limit(1);

  return row ?? null;
}

export async function findActiveStoreBySlug(
  slug: string,
): Promise<StoreRow | null> {
  const [row] = await db
    .select(selection)
    .from(stores)
    .innerJoin(categories, eq(stores.categoryId, categories.id))
    .where(
      and(
        sql`lower(${stores.slug}) = lower(${slug})`,
        isNull(stores.deletedAt),
      ),
    )
    .limit(1);

  return row ?? null;
}

export async function findUserAccount(
  id: string,
): Promise<{ id: string; email: string } | null> {
  const [row] = await db
    .select({ id: user.id, email: user.email })
    .from(user)
    .where(eq(user.id, id))
    .limit(1);

  return row ?? null;
}

export async function findUserByEmail(
  email: string,
): Promise<{ id: string } | null> {
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(sql`lower(${user.email}) = lower(${email})`)
    .limit(1);

  return row ?? null;
}

export async function deleteUser(id: string): Promise<void> {
  await db.delete(user).where(eq(user.id, id));
}

export async function slugExists(
  slug: string,
  excludeId?: string,
): Promise<boolean> {
  const filters = [sql`lower(${stores.slug}) = lower(${slug})`];
  if (excludeId) {
    filters.push(sql`${stores.id} <> ${excludeId}`);
  }

  const [row] = await db
    .select({ id: stores.id })
    .from(stores)
    .where(and(...filters))
    .limit(1);

  return Boolean(row);
}

export async function userExists(id: string): Promise<boolean> {
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, id))
    .limit(1);

  return Boolean(row);
}

export async function insertStore(values: {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  coverImageUrl: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string;
  address: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  openingHours: OpeningHours | null;
  currency: Currency;
  status: StoreStatus;
  categoryId: string;
  ownerUserId: string;
  sortOrder: number;
}): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.insert(stores).values(values);
    await linkStoreFiles(tx, values.id);
  });
}

/**
 * Whether the store has a live product priced in another currency than
 * `currency`: changing the store's currency would leave it inconsistent.
 */
export async function hasPricesInOtherCurrency(
  storeId: string,
  currency: Currency,
): Promise<boolean> {
  const [row] = await db
    .select({ id: products.id })
    .from(products)
    .where(
      and(
        eq(products.storeId, storeId),
        isNull(products.deletedAt),
        isNotNull(products.currency),
        ne(products.currency, currency),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/**
 * Products a buyer can order: active, not deleted, with a price above zero.
 * A store needs at least one before it can be published.
 */
function sellableProductExists(storeId: AnyColumn) {
  return sql`exists (
    select 1 from ${products}
    where ${products.storeId} = ${storeId}
      and ${products.status} = 'ACTIVE'
      and ${products.deletedAt} is null
      and ${products.price} > 0
  )`;
}

/** Whether the store has at least one product a buyer can order. */
export async function hasSellableProduct(storeId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: products.id })
    .from(products)
    .where(
      and(
        eq(products.storeId, storeId),
        eq(products.status, "ACTIVE"),
        isNull(products.deletedAt),
        sql`${products.price} > 0`,
      ),
    )
    .limit(1);
  return row !== undefined;
}

/**
 * Makes a draft store public. The status and the products are checked in the
 * same statement, so a store suspended a moment ago is never reactivated and
 * a store is never published empty. False if it was not a draft or has no
 * sellable product.
 */
export async function publishDraftStore(id: string): Promise<boolean> {
  const rows = await db
    .update(stores)
    .set({ status: "ACTIVE", updatedAt: new Date() })
    .where(
      and(
        eq(stores.id, id),
        eq(stores.status, "DRAFT"),
        isNull(stores.deletedAt),
        sellableProductExists(stores.id),
      ),
    )
    .returning({ id: stores.id });

  return rows.length > 0;
}

export async function updateStore(
  id: string,
  values: Partial<{
    name: string;
    slug: string;
    description: string | null;
    logoUrl: string | null;
    coverImageUrl: string | null;
    phone: string | null;
    whatsapp: string | null;
    email: string;
    address: string | null;
    city: string | null;
    latitude: number | null;
    longitude: number | null;
    openingHours: OpeningHours | null;
    currency: Currency;
    acceptsCash: boolean;
    acceptsTransfer: boolean;
    transferBanks: string[];
    deliveryFee: number;
    status: StoreStatus;
    statusReason: string | null;
    suspendedForPayment: boolean;
    categoryId: string;
    ownerUserId: string;
    sortOrder: number;
    updatedAt: Date;
  }>,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .update(stores)
      .set(values)
      .where(and(eq(stores.id, id), isNull(stores.deletedAt)))
      .returning({ id: stores.id });
    if (
      rows.length > 0 &&
      (values.logoUrl !== undefined || values.coverImageUrl !== undefined)
    ) {
      await linkStoreFiles(tx, id);
    }
    return rows.length > 0;
  });
}

export async function deleteStore(id: string): Promise<void> {
  await db.delete(stores).where(eq(stores.id, id));
}

export async function softDeleteStore(id: string): Promise<Date | null> {
  const now = new Date();
  const [row] = await db
    .update(stores)
    .set({ deletedAt: now, updatedAt: now })
    .where(and(eq(stores.id, id), isNull(stores.deletedAt)))
    .returning({ deletedAt: stores.deletedAt });

  return row?.deletedAt ?? null;
}
