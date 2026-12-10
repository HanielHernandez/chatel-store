import { z } from "zod";
import {
  type Currency,
  currencies,
  maxProductImages,
  type ProductStatus,
  productStatuses,
} from "../../db/schema/catalog.js";

/** The largest price numeric(12, 2) can hold. */
const maxPrice = 9_999_999_999.99;

function hasAtMostTwoDecimals(value: number): boolean {
  const cents = value * 100;
  return Math.abs(cents - Math.round(cents)) < 1e-6;
}

/**
 * Product field rules, matching the `product` table. Every product schema
 * (catalog edits, imports) builds on these so the rules live in one place.
 */
export const productFields = {
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(5000).nullable(),
  price: z.number().nonnegative().max(maxPrice).refine(hasAtMostTwoDecimals, {
    message: "Price can have at most two decimals.",
  }),
  currency: z.enum(currencies),
  sku: z.string().trim().min(1).max(100).nullable(),
  /** Whole units on hand; null when the store does not track stock. */
  stock: z.number().int().nonnegative().max(2_147_483_647).nullable(),
  /** A product category's name, as an import gives it. */
  category: z.string().trim().min(1).max(100).nullable(),
} as const;

/**
 * One product as an import must deliver it before it can be created or
 * update an existing product. Price and currency are required and have no
 * default: a value the source did not state is reported as an error for the
 * owner to fix, never filled in.
 */
export const ProductImportSchema = z.object({
  name: productFields.name,
  description: productFields.description.optional().default(null),
  price: productFields.price,
  currency: productFields.currency,
  sku: productFields.sku.optional().default(null),
  stock: productFields.stock.optional().default(null),
  /**
   * The store category the product belongs to, by name. Confirming the
   * import creates the category when the store doesn't have it yet.
   */
  category: productFields.category.optional().default(null),
});

export type ProductImport = z.infer<typeof ProductImportSchema>;
export type ProductImportInput = z.input<typeof ProductImportSchema>;

function queryNumber(fallback: number, max: number) {
  return z.preprocess(
    (value) => (value === undefined || value === "" ? fallback : value),
    z.coerce.number().int().min(1).max(max),
  );
}

/**
 * A store's product list for its owner: every status unless `status` picks
 * one, newest first. `q` matches the name or SKU, ignoring case.
 */
export const listStoreProductsQuerySchema = z.object({
  page: queryNumber(1, 10_000),
  pageSize: queryNumber(20, 100),
  status: z.enum(productStatuses).optional(),
  q: z.string().trim().max(100).optional(),
  categoryId: z.uuid().optional(),
});

export type ListStoreProductsQuery = z.infer<
  typeof listStoreProductsQuerySchema
>;

/**
 * A store's public catalog: its active products, by name, optionally of
 * one category.
 */
export const catalogSorts = [
  "name",
  "newest",
  "updated",
  "price_asc",
  "price_desc",
] as const;

export type CatalogSort = (typeof catalogSorts)[number];

export const listCatalogProductsQuerySchema = z.object({
  page: queryNumber(1, 10_000),
  pageSize: queryNumber(24, 100),
  categoryId: z.uuid().optional(),
  /**
   * `name` (default, A to Z), `newest` (most recently created), `updated`
   * (most recently changed), `price_asc` or `price_desc`. Products without
   * a price go last in either price order.
   */
  sort: z.enum(catalogSorts).default("name"),
});

export type ListCatalogProductsQuery = z.infer<
  typeof listCatalogProductsQuerySchema
>;

/** An active product as anyone visiting the store sees it. */
export type CatalogProductResponse = {
  id: string;
  name: string;
  price: number | null;
  currency: Currency | null;
  imageUrl: string | null;
  categoryId: string | null;
};

/** A category of a store's public catalog, with its active products. */
export type CatalogCategoryResponse = {
  id: string;
  name: string;
  productCount: number;
};

/** A product as the API returns it to the store's owner. */
export type ProductResponse = {
  id: string;
  storeId: string;
  name: string;
  description: string | null;
  price: number | null;
  currency: Currency | null;
  sku: string | null;
  stock: number | null;
  categoryId: string | null;
  /** The category's name, for display; null when the product has none. */
  categoryName: string | null;
  imageUrl: string | null;
  status: ProductStatus;
  createdAt: string;
  updatedAt: string;
};

/** A product with its images in order; the first is the main image. */
export type ProductDetailResponse = ProductResponse & { images: string[] };

const productImagesField = z
  .array(z.url({ protocol: /^https?$/ }).max(2000))
  .max(maxProductImages)
  .refine((urls) => new Set(urls).size === urls.length, {
    message: "Each image can appear once.",
  });

/**
 * The fields an owner edits by hand. Unlike an import, a draft may lack a
 * price; the rules that join fields (a price needs a currency, an active
 * product needs a price) are checked against the saved values in the
 * service, so a partial update is judged as a whole.
 */
const editableProductFields = {
  name: productFields.name,
  description: productFields.description,
  price: productFields.price.nullable(),
  currency: productFields.currency.nullable(),
  sku: productFields.sku,
  stock: productFields.stock,
  /** One of the store's product categories, or null for none. */
  categoryId: z.uuid().nullable(),
  status: z.enum(productStatuses),
  /** Image URLs from the product image upload, main image first. */
  images: productImagesField,
};

export const createProductSchema = z.strictObject({
  name: editableProductFields.name,
  description: editableProductFields.description.optional().default(null),
  price: editableProductFields.price.optional().default(null),
  currency: editableProductFields.currency.optional().default(null),
  sku: editableProductFields.sku.optional().default(null),
  stock: editableProductFields.stock.optional().default(null),
  categoryId: editableProductFields.categoryId.optional().default(null),
  status: editableProductFields.status.optional().default("DRAFT"),
  images: editableProductFields.images.optional().default([]),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;

/** Any of the fields; those sent replace the saved ones. `images` replaces the whole list. */
export const updateProductSchema = z
  .strictObject({
    name: editableProductFields.name.optional(),
    description: editableProductFields.description.optional(),
    price: editableProductFields.price.optional(),
    currency: editableProductFields.currency.optional(),
    sku: editableProductFields.sku.optional(),
    stock: editableProductFields.stock.optional(),
    categoryId: editableProductFields.categoryId.optional(),
    status: editableProductFields.status.optional(),
    images: editableProductFields.images.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Send at least one field.",
  });

export type UpdateProductInput = z.infer<typeof updateProductSchema>;
