import { z } from "zod";
import type {
  Currency,
  OpeningHours,
  StoreStatus,
} from "../../db/schema/catalog.js";
import { currencies, storeStatuses } from "../../db/schema/catalog.js";
import { listQuerySchema } from "../../http/list-query.js";
import { openingHoursSchema } from "./opening-hours.js";

const name = z.string().trim().min(1).max(150);
const slug = z
  .string()
  .trim()
  .min(1)
  .max(180)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const description = z.string().trim().min(1).max(5000).nullable();
const logoUrl = z.url().max(2000).nullable();
const coverImageUrl = z.url().max(2000).nullable();
const address = z.string().trim().min(1).max(500).nullable();
/** Free text, so a town missing from the web's list still fits; spaces are collapsed. */
const city = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .transform((value) => value.replace(/\s+/g, " "))
  .nullable();
const latitude = z.number().min(-90).max(90).nullable();
const longitude = z.number().min(-180).max(180).nullable();
const categoryId = z.uuid();
const phone = z.string().trim().min(1).max(30).nullable();
const whatsapp = z.string().trim().min(1).max(30).nullable();
const email = z.email();
const transferBanks = z
  .array(z.string().trim().min(1).max(60))
  .max(12)
  .transform((banks) => [...new Set(banks)]);
/** Charged on every delivery order, with at most two decimals. */
const deliveryFee = z
  .number()
  .min(0)
  .max(99_999)
  .refine((value) => Math.abs(Math.round(value * 100) - value * 100) < 1e-6, {
    error: "Usá como máximo dos decimales.",
  });
const sortOrder = z.number().int().min(0).max(1_000_000);
const ownerUserId = z.string().trim().min(1).max(128);

function coordinatesTogether(value: {
  latitude?: number | null;
  longitude?: number | null;
}) {
  return (value.latitude == null) === (value.longitude == null);
}

export const slugParamSchema = z.object({
  slug,
});

export const listStoresQuerySchema = listQuerySchema.extend({
  categoryId: z.uuid().optional(),
  /** For admins. Everyone else only ever gets active stores. */
  status: z.enum(storeStatuses).optional(),
});

/** The public store directory: active stores, filtered by city, category or name. */
export const storeDirectoryQuerySchema = z
  .object({
    page: listQuerySchema.shape.page,
    pageSize: z.preprocess(
      (value) => (value === undefined || value === "" ? 24 : value),
      z.coerce.number().int().min(1).max(60),
    ),
    city: z.string().trim().min(1).max(80).optional(),
    categoryId: z.uuid().optional(),
    q: z.string().trim().min(1).max(100).optional(),
    /**
     * The buyer's location ("Cerca de mí"): with it, only stores with a map
     * point are listed, nearest first, each with its distance.
     */
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    /** With a location, leaves out stores farther than this. */
    radiusKm: z.coerce.number().positive().max(500).optional(),
  })
  .refine((value) => (value.lat === undefined) === (value.lng === undefined), {
    error: "lat and lng must be sent together.",
  })
  .refine((value) => value.radiusKm === undefined || value.lat !== undefined, {
    error: "radiusKm needs lat and lng.",
  });

export type StoreDirectoryQuery = z.infer<typeof storeDirectoryQuerySchema>;

/** A store as the directory lists it: only what its card shows. */
export type DirectoryStoreResponse = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  city: string | null;
  avgRating: number | null;
  reviewCount: number;
  category: { id: string; name: string };
  /** Straight-line distance from the buyer, in km; null without a location. */
  distanceKm: number | null;
};

/** A city with how many active stores it has, for the directory's filter. */
export type DirectoryCityResponse = {
  name: string;
  storeCount: number;
};

/** Publishes (or reactivates) a store, or suspends it with a reason. */
export const storeStatusSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("ACTIVE") }),
  z.strictObject({
    status: z.literal("SUSPENDED"),
    /** Shown to anyone who visits the store's page. */
    reason: z.string().trim().min(1).max(500),
  }),
]);

export type StoreStatusInput = z.infer<typeof storeStatusSchema>;

export const createStoreSchema = z
  .object({
    name,
    slug: slug.optional(),
    description: description.optional(),
    logoUrl: logoUrl.optional(),
    coverImageUrl: coverImageUrl.optional(),
    address: address.optional(),
    city: city.optional(),
    latitude: latitude.optional(),
    longitude: longitude.optional(),
    openingHours: openingHoursSchema.optional(),
    /** Every price in the store, and every order, uses it. */
    currency: z.enum(currencies).optional(),
    /** Only an admin's choice counts; anyone else's store starts as a draft. */
    status: z.enum(["DRAFT", "ACTIVE"]).optional(),
    categoryId,
    phone: phone.optional(),
    whatsapp: whatsapp.optional(),
    email,
    sortOrder: sortOrder.optional(),
  })
  .refine(coordinatesTogether, {
    error: "Latitude and longitude must be sent together.",
  });

export const ownerStoreSchema = z
  .object({
    name,
    description: z.string().trim().min(1).max(5000),
    categoryId,
    logoUrl: z.url().max(2000).optional(),
    coverImageUrl: z.url().max(2000).optional(),
    address: z.string().trim().min(1).max(500).optional(),
    city: city.unwrap().optional(),
    latitude: latitude.optional(),
    longitude: longitude.optional(),
    phone: z.string().trim().min(1).max(30).optional(),
    whatsapp: whatsapp.unwrap().optional(),
    email: z.email().optional(),
    openingHours: openingHoursSchema.optional(),
    currency: z.enum(currencies).optional(),
  })
  .refine(coordinatesTogether, {
    error: "Latitude and longitude must be sent together.",
  });

export const updateStoreSchema = z
  .object({
    name: name.optional(),
    slug: slug.optional(),
    description: description.optional(),
    logoUrl: logoUrl.optional(),
    coverImageUrl: coverImageUrl.optional(),
    address: address.optional(),
    city: city.optional(),
    latitude: latitude.optional(),
    longitude: longitude.optional(),
    openingHours: openingHoursSchema.optional(),
    /** Every price in the store, and every order, uses it. */
    currency: z.enum(currencies).optional(),
    categoryId: categoryId.optional(),
    phone: phone.optional(),
    whatsapp: whatsapp.optional(),
    email: email.optional(),
    sortOrder: sortOrder.optional(),
    ownerUserId: ownerUserId.optional(),
    acceptsCash: z.boolean().optional(),
    acceptsTransfer: z.boolean().optional(),
    transferBanks: transferBanks.optional(),
    deliveryFee: deliveryFee.optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    error: "At least one field is required",
  })
  .refine(coordinatesTogether, {
    error: "Latitude and longitude must be sent together.",
  });

export type ListStoresQuery = z.infer<typeof listStoresQuerySchema>;
export type CreateStoreInput = z.infer<typeof createStoreSchema>;
export type OwnerStoreInput = z.infer<typeof ownerStoreSchema>;
export type UpdateStoreInput = z.infer<typeof updateStoreSchema>;

export type StoreResponse = {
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
  /** Charged on delivery orders, in the store's currency. */
  deliveryFee: number;
  status: StoreStatus;
  /** Why it is suspended; null otherwise. */
  statusReason: string | null;
  /** Suspended because the owner's plan expired; renewing reactivates it. */
  suspendedForPayment: boolean;
  /** Average stars of its products' reviews; null until it has one. */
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
