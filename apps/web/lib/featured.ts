import { apiRequest } from "@/lib/api";
import type { ProductCurrency } from "@/lib/products";

export type FeaturedStore = {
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

export type FeaturedProduct = {
  id: string;
  name: string;
  price: number | null;
  currency: ProductCurrency | null;
  imageUrl: string | null;
  avgRating: number | null;
  reviewCount: number;
  /** The store tracks stock and has none left. */
  soldOut: boolean;
  store: { id: string; name: string; slug: string };
};

/** The best reviewed stores, for the home page. */
export async function listFeaturedStores(limit = 10) {
  const { items } = await apiRequest<{ items: FeaturedStore[] }>(
    `/api/featured/stores?limit=${limit}`,
  );
  return items;
}

/** The best rated products, for the home page. */
export async function listFeaturedProducts(limit = 20) {
  const { items } = await apiRequest<{ items: FeaturedProduct[] }>(
    `/api/featured/products?limit=${limit}`,
  );
  return items;
}

/** The products with the most units sold, for the home page. */
export async function listBestSellers(limit = 10) {
  const { items } = await apiRequest<{ items: FeaturedProduct[] }>(
    `/api/featured/best-sellers?limit=${limit}`,
  );
  return items;
}
