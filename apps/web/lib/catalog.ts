import { apiRequest } from "@/lib/api";

export type CategoryRecord = {
  id: string;
  name: string;
  sortOrder: number;
};

export type Weekday =
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

/** Days that share the same hours. `close` before `open` means next day. */
export type ScheduleGroup = {
  days: Weekday[];
  open: string;
  close: string;
};

/** A day in no group is closed. A store with `null` never gave its hours. */
export type OpeningHours = ScheduleGroup[];

export type StoreStatus = "DRAFT" | "ACTIVE" | "SUSPENDED" | "CLOSED";

export type StoreRecord = {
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
  currency: "NIO" | "USD";
  acceptsCash: boolean;
  acceptsTransfer: boolean;
  /** The banks the store takes transfers in. */
  transferBanks: string[];
  /** Added to delivery orders, in the store's currency. */
  deliveryFee: number;
  status: StoreStatus;
  /** Why it is suspended; null otherwise. */
  statusReason: string | null;
  /** Suspended because the owner's plan expired; a payment reactivates it. */
  suspendedForPayment?: boolean;
  avgRating: number | null;
  reviewCount: number;
  categoryId: string;
  category: {
    id: string;
    name: string;
  };
  ownerUserId: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};

export type PageResult<T> = {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
};

export type StoreListQuery = {
  page: number;
  pageSize: number;
  sort: "order" | "name" | "createdAt" | "updatedAt";
  order: "asc" | "desc";
  /** Admins only; everyone else always gets active stores. */
  status?: StoreStatus;
};

export type CreateStoreInput = {
  name: string;
  slug?: string;
  description?: string | null;
  logoUrl?: string;
  coverImageUrl?: string;
  address?: string | null;
  city?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  openingHours?: OpeningHours | null;
  status?: StoreStatus;
  categoryId: string;
  phone?: string | null;
  whatsapp?: string | null;
  email: string;
  sortOrder?: number;
};

export function listMyStores() {
  return apiRequest<StoreRecord[]>("/api/stores/mine");
}

export function getStoreBySlug(slug: string) {
  return apiRequest<StoreRecord>(
    `/api/stores/slug/${encodeURIComponent(slug)}`,
  );
}

export function listStores(query: StoreListQuery) {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
    sort: query.sort,
    order: query.order,
  });
  if (query.status) {
    params.set("status", query.status);
  }

  return apiRequest<PageResult<StoreRecord>>(`/api/stores?${params}`);
}

/** Every store, by name, for admin filters. */
export async function listAllStores(): Promise<StoreRecord[]> {
  const items: StoreRecord[] = [];
  let page = 1;
  let total = 0;

  do {
    const result = await listStores({
      page,
      pageSize: 100,
      sort: "name",
      order: "asc",
    });
    total = result.total;
    items.push(...result.items);
    page += 1;
  } while (items.length < total && page <= 20);

  return items;
}

/** Approves or reactivates a store, or suspends it with a public reason. */
export function setStoreStatus(
  id: string,
  change: { status: "ACTIVE" } | { status: "SUSPENDED"; reason: string },
) {
  return apiRequest<StoreRecord>(`/api/stores/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify(change),
  });
}

export async function listCategories(): Promise<CategoryRecord[]> {
  const items: CategoryRecord[] = [];
  let page = 1;
  let total = 0;

  do {
    const result = await apiRequest<PageResult<CategoryRecord>>(
      `/api/categories?page=${page}&pageSize=100&sort=name&order=asc`,
    );
    total = result.total;
    items.push(...result.items);
    page += 1;
  } while (items.length < total && page <= 10);

  return items;
}

export function createCategory(name: string) {
  return apiRequest<CategoryRecord>("/api/categories", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export function createStore(input: CreateStoreInput) {
  return apiRequest<StoreRecord>("/api/stores", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export type UpdateStoreInput = {
  acceptsCash?: boolean;
  acceptsTransfer?: boolean;
  transferBanks?: string[];
  deliveryFee?: number;
  name?: string;
  description?: string | null;
  logoUrl?: string | null;
  coverImageUrl?: string | null;
  address?: string | null;
  city?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  openingHours?: OpeningHours | null;
  categoryId?: string;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string;
};

export function updateStore(id: string, input: UpdateStoreInput) {
  return apiRequest<StoreRecord>(`/api/stores/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}
