import { type AnyColumn, and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import { categories, products, stores } from "../../db/schema/catalog.js";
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

/** The best reviewed products that anyone can see: active, in an active store. */
export async function listFeaturedProducts(
  limit: number,
): Promise<FeaturedProductResponse[]> {
  const rows = await db
    .select({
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
    })
    .from(products)
    .innerJoin(stores, eq(products.storeId, stores.id))
    .where(
      and(
        eq(products.status, "ACTIVE"),
        isNull(products.deletedAt),
        eq(stores.status, "ACTIVE"),
        isNull(stores.deletedAt),
      ),
    )
    .orderBy(
      ...bestRated(
        products.avgRating,
        products.reviewCount,
        products.createdAt,
      ),
    )
    .limit(limit);

  return rows.map(({ storeId, storeName, storeSlug, ...product }) => ({
    ...product,
    store: { id: storeId, name: storeName, slug: storeSlug },
  }));
}
