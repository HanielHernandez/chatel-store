import { z } from "zod";
import type { OpeningHours, StoreStatus } from "../../db/schema/catalog.js";
import { storeStatuses } from "../../db/schema/catalog.js";
import { listQuerySchema } from "../../http/list-query.js";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const dayHours = z.object({ open: time, close: time }).nullable();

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
const status = z.enum(storeStatuses);
export const openingHoursSchema = z
  .object({
    monday: dayHours.optional(),
    tuesday: dayHours.optional(),
    wednesday: dayHours.optional(),
    thursday: dayHours.optional(),
    friday: dayHours.optional(),
    saturday: dayHours.optional(),
    sunday: dayHours.optional(),
  })
  .nullable();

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
});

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
    status: status.optional(),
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
    status: status.optional(),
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
  status: StoreStatus;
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
