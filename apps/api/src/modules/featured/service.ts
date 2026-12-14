import {
  type AnyColumn,
  and,
  desc,
  eq,
  inArray,
  isNull,
  sql,
} from "drizzle-orm";
import { db } from "../../db/client.js";
import { categories, products, stores } from "../../db/schema/catalog.js";
import { orderItems, orders } from "../../db/schema/orders.js";
import type {
  FeaturedProductResponse,
  FeaturedStoreResponse,
} from "./schemas.js";

/**
 * Best rated first; the unrated come last, so a young marketplace still
 * fills the home page. Ties go to the one with more reviews, then the newest.
 */
const bestRated = (
  rating: AnyColumn,
  reviews: AnyColumn,
  created: AnyColumn,
) => [sql`${rating} desc nulls last`, desc(reviews), desc(created)];

/** The best reviewed active stores. */
export async function listFeaturedStores(
  limit: number,
): Promise<FeaturedStoreResponse[]> {
  const rows = await db
    .select({
      id: stores.id,
      name: stores.name,
      slug: stores.slug,
      description: stores.description,
      logoUrl: stores.logoUrl,
      coverImageUrl: stores.coverImageUrl,
      address: stores.address,
      city: stores.city,
      avgRating: stores.avgRating,
      reviewCount: stores.reviewCount,
      categoryId: categories.id,
      categoryName: categories.name,
    })
    .from(stores)
    .innerJoin(categories, eq(stores.categoryId, categories.id))
    .where(and(eq(stores.status, "ACTIVE"), isNull(stores.deletedAt)))
    .orderBy(
      ...bestRated(stores.avgRating, stores.reviewCount, stores.createdAt),
    )
    .limit(limit);

  return rows.map(({ categoryId, categoryName, ...store }) => ({
    ...store,
    category: { id: categoryId, name: categoryName },
  }));
}

/** The columns of a product card, with its store's. */
const productCard = {
  id: products.id,
  name: products.name,
  price: products.price,
  currency: products.currency,
  imageUrl: products.imageUrl,
  avgRating: products.avgRating,
  reviewCount: products.reviewCount,
  soldOut: sql<boolean>`coalesce(${products.stock} = 0, false)`,
  storeId: stores.id,
  storeName: stores.name,
  storeSlug: stores.slug,
};

/** A product anyone can see: active, in an active store. */
const publicProduct = () =>
  and(
    eq(products.status, "ACTIVE"),
    isNull(products.deletedAt),
    eq(stores.status, "ACTIVE"),
    isNull(stores.deletedAt),
  );

type ProductRow = Omit<FeaturedProductResponse, "store"> & {
  storeId: string;
  storeName: string;
  storeSlug: string;
};

const toResponse = ({
  storeId,
  storeName,
  storeSlug,
  ...product
}: ProductRow): FeaturedProductResponse => ({
  ...product,
  store: { id: storeId, name: storeName, slug: storeSlug },
});

/** The best reviewed public products. */
export async function listFeaturedProducts(
  limit: number,
): Promise<FeaturedProductResponse[]> {
  const rows = await db
    .select(productCard)
    .from(products)
    .innerJoin(stores, eq(products.storeId, stores.id))
    .where(publicProduct())
    .orderBy(
      ...bestRated(
        products.avgRating,
        products.reviewCount,
        products.createdAt,
      ),
    )
    .limit(limit);

  return rows.map(toResponse);
}

/**
 * The public products with the most units sold, all time. A sale is an order
 * the store took on; pending, rejected and cancelled ones don't count.
 * Products never sold are left out, and the quantities stay private.
 */
export async function listBestSellers(
  limit: number,
): Promise<FeaturedProductResponse[]> {
  const rows = await db
    .select(productCard)
    .from(orderItems)
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .innerJoin(products, eq(orderItems.productId, products.id))
    .innerJoin(stores, eq(products.storeId, stores.id))
    .where(
      and(
        inArray(orders.status, ["accepted", "ready", "completed"]),
        publicProduct(),
      ),
    )
    .groupBy(products.id, stores.id)
    .orderBy(
      desc(sql`sum(${orderItems.quantity})`),
      ...bestRated(
        products.avgRating,
        products.reviewCount,
        products.createdAt,
      ),
    )
    .limit(limit);

  return rows.map(toResponse);
}
