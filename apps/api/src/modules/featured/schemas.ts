import { z } from "zod";
import type { Currency } from "../../db/schema/catalog.js";

/** How many featured stores the home page shows. */
export const featuredStoresLimit = 10;

/** How many featured products the home page shows. */
export const featuredProductsLimit = 20;

/** How many best selling products the home page shows. */
export const bestSellersLimit = 10;

const limit = (fallback: number) =>
  z.preprocess(
    (value) => (value === undefined || value === "" ? fallback : value),
    z.coerce.number().int().min(1).max(fallback),
  );

export const featuredStoresQuerySchema = z.object({
  limit: limit(featuredStoresLimit),
});

export const featuredProductsQuerySchema = z.object({
  limit: limit(featuredProductsLimit),
});

export const bestSellersQuerySchema = z.object({
  limit: limit(bestSellersLimit),
});

export type FeaturedStoreResponse = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  coverImageUrl: string | null;
  address: string | null;
  city: string | null;
  avgRating: number | null;
  reviewCount: number;
  category: { id: string; name: string };
};

export type FeaturedProductResponse = {
  id: string;
  name: string;
  price: number | null;
  currency: Currency | null;
  imageUrl: string | null;
  avgRating: number | null;
  reviewCount: number;
  /** The store tracks stock and has none left. */
  soldOut: boolean;
  store: { id: string; name: string; slug: string };
};
