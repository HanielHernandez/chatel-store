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
const latitude = z.number().min(-90).max(90).nullable();
const longitude = z.number().min(-180).max(180).nullable();
const categoryId = z.uuid();
const phone = z.string().trim().min(1).max(30).nullable();
const whatsapp = z.string().trim().min(1).max(30).nullable();
const email = z.email();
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
    latitude: latitude.optional(),
    longitude: longitude.optional(),
    phone: z.string().trim().min(1).max(30).optional(),
    email: z.email().optional(),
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
  latitude: number | null;
  longitude: number | null;
  openingHours: OpeningHours | null;
  currency: Currency;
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
