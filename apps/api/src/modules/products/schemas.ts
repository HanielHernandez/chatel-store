import { z } from "zod";
import {
  type Currency,
  currencies,
  maxProductImages,
  maxProductVariants,
  type ProductStatus,
  productStatuses,
} from "../../db/schema/catalog.js";
import { productSearchSorts } from "../../services/search/products.js";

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

/** An optional price bound from a query string. */
function queryPrice() {
  return z.preprocess(
    (value) => {
      if (value === undefined || value === "") {
        return undefined;
      }
      return typeof value === "string" ? Number(value) : value;
    },
    z
      .number()
      .nonnegative()
      .max(maxPrice)
      .refine(hasAtMostTwoDecimals, {
        message: "Price can have at most two decimals.",
      })
      .optional(),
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

/** Every store's products, for admins; `storeId` narrows them to one. */
export const listAllProductsQuerySchema = listStoreProductsQuerySchema.extend({
  storeId: z.uuid().optional(),
});

export type ListAllProductsQuery = z.infer<typeof listAllProductsQuerySchema>;

/**
 * A store's public catalog: its active products, by name, optionally of
 * one category.
 */
export const listCatalogProductsQuerySchema = z.object({
  page: queryNumber(1, 10_000),
  pageSize: queryNumber(24, 100),
  categoryId: z.uuid().optional(),
  /** Words to search for in names, categories, SKUs and descriptions. */
  q: z.string().trim().max(200).optional(),
  /**
   * `relevance` (the default with `q`), `name` (the default without),
   * `newest`, `updated`, `price_asc` or `price_desc`.
   */
  sort: z.enum(productSearchSorts).optional(),
});

export type ListCatalogProductsQuery = z.infer<
  typeof listCatalogProductsQuerySchema
>;

/**
 * Every store's public products. `category` is the category's name, so the
 * same name in two stores is one filter.
 */
export const searchProductsQuerySchema = z
  .object({
    page: queryNumber(1, 10_000),
    pageSize: queryNumber(24, 100),
    q: z.string().trim().max(200).optional(),
    category: z.string().trim().min(1).max(200).optional(),
    /** Only products of stores in this store category (the admin list). */
    storeCategory: z.uuid().optional(),
    /**
     * Inclusive price bounds. The number ignores the currency. A product with
     * no price stays in the results only when neither bound is set.
     */
    priceMin: queryPrice(),
    priceMax: queryPrice(),
    sort: z.enum(productSearchSorts).optional(),
  })
  .refine(
    (query) =>
      query.priceMin === undefined ||
      query.priceMax === undefined ||
      query.priceMin <= query.priceMax,
    {
      path: ["priceMin"],
      message: "priceMin cannot be greater than priceMax.",
    },
  );

export type SearchProductsQuery = z.infer<typeof searchProductsQuerySchema>;

/** Up to 10 matches for the navbar, before the visitor opens the results. */
export const suggestProductsQuerySchema = z.object({
  q: z.string().trim().min(1).max(200),
});

export type SuggestProductsQuery = z.infer<typeof suggestProductsQuerySchema>;
/** An active product as anyone visiting the store sees it. */
export type CatalogProductResponse = {
  id: string;
  name: string;
  price: number | null;
  currency: Currency | null;
  imageUrl: string | null;
  categoryId: string | null;
  /** The store tracks stock and has none left. */
  soldOut: boolean;
};

/** A page of the public catalog, with counts for the category filter. */
export type CatalogPageResponse = {
  items: CatalogProductResponse[];
  page: number;
  pageSize: number;
  /** Matches with the category filter applied. */
  total: number;
  /** Matches across every category, and per category id, for the same `q`. */
  facets: { total: number; categories: Record<string, number> };
};

/** One public product in a marketplace search, with the store that sells it. */
export type SearchProductResponse = {
  id: string;
  name: string;
  price: number | null;
  currency: Currency | null;
  imageUrl: string | null;
  categoryName: string | null;
  storeName: string;
  storeSlug: string;
  /** The store tracks stock and has none left. */
  soldOut: boolean;
};

/** A page of products from every store, with category counts and price bounds. */
export type SearchPageResponse = {
  items: SearchProductResponse[];
  page: number;
  pageSize: number;
  total: number;
  facets: {
    total: number;
    categories: Record<string, number>;
    /**
     * Lowest and highest price for the same search and category, ignoring the
     * slider. Null when no match has a price.
     */
    price: { min: number; max: number } | null;
  };
};

/**
 * One active product as anyone sees it on its page, with the store's public
 * contact details so the visitor can order.
 */
export type PublicProductResponse = {
  id: string;
  name: string;
  description: string | null;
  price: number | null;
  currency: Currency | null;
  /** Image URLs, main image first. */
  images: string[];
  /**
   * The store tracks stock and has none left. With variants: every variant
   * is sold out.
   */
  soldOut: boolean;
  /**
   * The choices the buyer must pick one of, in the owner's order; empty
   * when the product has none. `price` is what the variant sells for.
   */
  variants: PublicVariantResponse[];
  /** Average stars of its reviews; null until it has one. */
  avgRating: number | null;
  reviewCount: number;
  category: { id: string; name: string } | null;
  store: {
    id: string;
    name: string;
    slug: string;
    avgRating: number | null;
    reviewCount: number;
    description: string | null;
    logoUrl: string | null;
    whatsapp: string | null;
    phone: string | null;
    email: string;
  };
};

/** A variant as anyone sees it: the exact stock stays private. */
export type PublicVariantResponse = {
  id: string;
  name: string;
  price: number | null;
  soldOut: boolean;
};

/** A variant as its store's owner edits it. */
export type VariantResponse = {
  id: string;
  name: string;
  /** Null: sells at the product's price. */
  price: number | null;
  stock: number | null;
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

/** A product in the admin list, with the store that sells it. */
export type AdminProductResponse = ProductResponse & { storeName: string };

/**
 * A product with its images in order (the first is the main image) and its
 * variants in order.
 */
export type ProductDetailResponse = ProductResponse & {
  images: string[];
  variants: VariantResponse[];
};

const productImagesField = z
  .array(z.url({ protocol: /^https?$/ }).max(2000))
  .max(maxProductImages)
  .refine((urls) => new Set(urls).size === urls.length, {
    message: "Each image can appear once.",
  });

/**
 * A product's variants, in display order. An existing variant keeps its
 * `id`, so carts that hold it stay valid; one without an id is new, and a
 * saved variant left out is removed.
 */
const productVariantsField = z
  .array(
    z.strictObject({
      id: z.uuid().optional(),
      name: z.string().trim().min(1).max(100),
      price: productFields.price.nullable().optional().default(null),
      stock: productFields.stock.optional().default(null),
    }),
  )
  .max(maxProductVariants)
  .superRefine((variants, ctx) => {
    const names = new Set<string>();
    const ids = new Set<string>();
    variants.forEach((variant, index) => {
      const name = variant.name.toLocaleLowerCase("es");
      if (names.has(name)) {
        ctx.addIssue({
          code: "custom",
          path: [index, "name"],
          message: "Ya hay una variante con este nombre.",
        });
      }
      names.add(name);
      if (variant.id) {
        if (ids.has(variant.id)) {
          ctx.addIssue({
            code: "custom",
            path: [index, "id"],
            message: "Each variant can appear once.",
          });
        }
        ids.add(variant.id);
      }
    });
  });

export type VariantInput = z.infer<typeof productVariantsField>[number];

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
  /** Replaces the whole list; an empty list removes every variant. */
  variants: productVariantsField,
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
  variants: editableProductFields.variants.optional().default([]),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;

/**
 * Any of the fields; those sent replace the saved ones. `images` and
 * `variants` each replace the whole list.
 */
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
    variants: editableProductFields.variants.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Send at least one field.",
  });

export type UpdateProductInput = z.infer<typeof updateProductSchema>;

/** How a currency is named in messages to sellers and customers. */
export const currencyNames: Record<Currency, string> = {
  NIO: "córdobas (C$)",
  USD: "dólares (US$)",
};
