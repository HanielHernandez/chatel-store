import { apiRequest } from "@/lib/api";
import type { PageResult } from "@/lib/catalog";

export type DirectoryStore = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  city: string | null;
  avgRating: number | null;
  reviewCount: number;
  category: { id: string; name: string };
  /** Distance from the buyer in km, only when listing by location. */
  distanceKm: number | null;
};

export type DirectoryCity = { name: string; storeCount: number };

export type StoreDirectoryQuery = {
  page: number;
  city?: string;
  categoryId?: string;
  q?: string;
  lat?: number;
  lng?: number;
};

export const directoryPageSize = 24;

/** Active stores for the public directory, with the cities to filter by. */
export function getStoreDirectory(query: StoreDirectoryQuery) {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(directoryPageSize),
  });
  if (query.city) {
    params.set("city", query.city);
  }
  if (query.categoryId) {
    params.set("categoryId", query.categoryId);
  }
  if (query.q) {
    params.set("q", query.q);
  }
  if (query.lat !== undefined && query.lng !== undefined) {
    params.set("lat", String(query.lat));
    params.set("lng", String(query.lng));
  }
  return apiRequest<PageResult<DirectoryStore> & { cities: DirectoryCity[] }>(
    `/api/stores/directory?${params}`,
  );
}
