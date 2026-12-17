import { isAdminRole } from "../../auth/roles.js";
import type { AuthUser } from "../../auth/session.js";
import { isUniqueViolation } from "../../db/postgres.js";
import type { Currency } from "../../db/schema/catalog.js";
import { ApiError } from "../../http/errors.js";
import type { Page } from "../../http/list-query.js";
import {
  searchProducts,
  searchStoreProducts,
  suggestProducts,
} from "../../services/search/products.js";
import { uploadedImagesAllowed } from "../files/service.js";
import { checkProductLimit, checkProductListsLimit } from "../plans/service.js";
import {
  findCategoryNames,
  findStoreCategory,
} from "../product-categories/repository.js";
import { canManageStore } from "../stores/access.js";
import { findActiveStore } from "../stores/repository.js";
import {
  findProduct,
  insertProduct,
  listCatalogCategories,
  listProductImages,
  listProductsByStore,
  listProductsOfAllStores,
  listProductVariants,
  listVariantIds,
  type ProductRow,
  skuTaken,
  softDeleteProduct,
  updateProductRow,
  type VariantRow,
} from "./repository.js";
import type {
  AdminProductResponse,
  CatalogCategoryResponse,
  CatalogPageResponse,
  CatalogProductResponse,
  CreateProductInput,
  ListAllProductsQuery,
  ListCatalogProductsQuery,
  ListStoreProductsQuery,
  ProductDetailResponse,
  ProductResponse,
  PublicProductResponse,
  SearchPageResponse,
  SearchProductResponse,
  SearchProductsQuery,
  UpdateProductInput,
  VariantInput,
  VariantResponse,
} from "./schemas.js";
import { currencyNames } from "./schemas.js";

function toProductResponse(
  row: ProductRow,
  categoryNames: Map<string, string>,
): ProductResponse {
  return {
    id: row.id,
    storeId: row.storeId,
    name: row.name,
    description: row.description,
    price: row.price,
    currency: row.currency,
    sku: row.sku,
    stock: row.stock,
    categoryId: row.categoryId,
    categoryName: row.categoryId
      ? (categoryNames.get(row.categoryId) ?? null)
      : null,
    imageUrl: row.imageUrl,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toVariantResponse(row: VariantRow): VariantResponse {
  return { id: row.id, name: row.name, price: row.price, stock: row.stock };
}

async function toDetail(
  row: ProductRow,
  images: string[],
  variants: VariantRow[],
): Promise<ProductDetailResponse> {
  const names = await findCategoryNames([row.categoryId]);
  return {
    ...toProductResponse(row, names),
    images,
    variants: variants.map(toVariantResponse),
  };
}

/**
 * A variant sold out: it tracks stock and has none left. A product with
 * variants is sold out when every variant is.
 */
const variantSoldOut = (variant: { stock: number | null }) =>
  variant.stock === 0;

/**
 * Saved variants keep their id; an id that is not one of this product's
 * variants (another product's, or one deleted meanwhile) is refused.
 */
function checkVariantIds(variants: VariantInput[], savedIds: string[]): void {
  const saved = new Set(savedIds);
  const errors: FieldErrors = {};
  variants.forEach((variant, index) => {
    if (variant.id && !saved.has(variant.id)) {
      errors[`variants.${index}`] = [
        "Esta variante ya no existe. Recargá el producto.",
      ];
    }
  });
  if (Object.keys(errors).length > 0) {
    invalid(errors);
  }
}

/** The store, if the actor may manage it. */
export async function managedStore(actor: AuthUser, storeId: string) {
  const store = await findActiveStore(storeId);
  if (!store) {
    throw new ApiError(404, "NOT_FOUND", "Store was not found.");
  }
  if (!canManageStore(actor, store.ownerUserId)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "You cannot manage this store's products.",
    );
  }
  return store;
}

/**
 * A product of a store the actor manages. Someone else's product answers
 * like a missing one, so product ids leak nothing.
 */
async function managedProduct(
  actor: AuthUser,
  productId: string,
): Promise<ProductRow> {
  const product = await findProduct(productId);
  const store = product ? await findActiveStore(product.storeId) : null;
  if (!product || !store || !canManageStore(actor, store.ownerUserId)) {
    throw new ApiError(404, "NOT_FOUND", "Product was not found.");
  }
  return product;
}

type FieldErrors = Record<string, string[]>;

/**
 * A store sells in one currency. A price without a currency takes the
 * store's, and a price in another currency is refused.
 */
function inStoreCurrency<
  T extends { price?: number | null; currency?: Currency | null },
>(values: T, storeCurrency: Currency): T {
  if (
    values.currency !== undefined &&
    values.currency !== null &&
    values.currency !== storeCurrency
  ) {
    invalid({
      currency: [`Esta tienda vende en ${currencyNames[storeCurrency]}.`],
    });
  }
  if (
    values.price !== undefined &&
    values.price !== null &&
    (values.currency === undefined || values.currency === null)
  ) {
    return { ...values, currency: storeCurrency };
  }
  return values;
}

function invalid(fieldErrors: FieldErrors): never {
  throw new ApiError(
    400,
    "VALIDATION_ERROR",
    "Revisá los datos del producto.",
    { formErrors: [], fieldErrors },
  );
}

/**
 * The rules that join fields, judged on the values the product will have:
 * a price needs a currency, and an active product needs a price.
 */
function checkProductRules(product: {
  price: number | null;
  currency: string | null;
  status: string;
}): void {
  const errors: FieldErrors = {};
  if (product.price !== null && product.currency === null) {
    errors.currency = ["Elegí la moneda del precio."];
  }
  if (product.status === "ACTIVE" && product.price === null) {
    errors.price = ["Un producto activo necesita un precio."];
  }
  if (Object.keys(errors).length > 0) {
    invalid(errors);
  }
}

/**
 * Product images must come from our product image upload, for this store:
 * other URLs could show anything on the store's page, or track its visitors.
 * Images the product already has pass.
 */
async function checkImageUrls(
  actor: AuthUser,
  storeId: string,
  urls: string[],
  saved: string[] = [],
): Promise<void> {
  if (
    !(await uploadedImagesAllowed(actor, {
      urls,
      kind: "product",
      storeId,
      saved,
    }))
  ) {
    invalid({
      images: ["Subí las imágenes desde el formulario del producto."],
    });
  }
}

/** A category must be one of the product's own store. */
async function checkCategory(
  storeId: string,
  categoryId: string | null | undefined,
): Promise<void> {
  if (categoryId && !(await findStoreCategory(storeId, categoryId))) {
    invalid({ categoryId: ["Esa categoría no existe en tu tienda."] });
  }
}

function skuConflict(): ApiError {
  return new ApiError(409, "SKU_TAKEN", "Otro producto ya usa este código.", {
    formErrors: [],
    fieldErrors: { sku: ["Otro producto ya usa este código."] },
  });
}

/**
 * Every product of a store, drafts and archived ones included, for its
 * owner or an admin. Customers will get their own list of active products.
 */
export async function listStoreProducts(
  actor: AuthUser,
  storeId: string,
  query: ListStoreProductsQuery,
): Promise<Page<ProductResponse>> {
  const store = await managedStore(actor, storeId);
  const { items, total } = await listProductsByStore(
    store.id,
    {
      status: query.status,
      q: query.q || undefined,
      categoryId: query.categoryId,
    },
    query.page,
    query.pageSize,
  );
  const names = await findCategoryNames(items.map((item) => item.categoryId));
  return {
    items: items.map((item) => toProductResponse(item, names)),
    page: query.page,
    pageSize: query.pageSize,
    total,
  };
}

/** The products of every store, or of one, for admins. */
export async function listAllProducts(
  actor: AuthUser,
  query: ListAllProductsQuery,
): Promise<Page<AdminProductResponse>> {
  if (!isAdminRole(actor.role)) {
    throw new ApiError(403, "FORBIDDEN", "Only admins can see every product.");
  }
  const { items, total } = await listProductsOfAllStores(
    {
      storeId: query.storeId,
      status: query.status,
      q: query.q || undefined,
      categoryId: query.categoryId,
    },
    query.page,
    query.pageSize,
  );
  const names = await findCategoryNames(
    items.map((item) => item.product.categoryId),
  );
  return {
    items: items.map((item) => ({
      ...toProductResponse(item.product, names),
      storeName: item.storeName,
    })),
    page: query.page,
    pageSize: query.pageSize,
    total,
  };
}

/** A store anyone may browse: an active one that is not deleted. */
async function publicStore(storeId: string) {
  const store = await findActiveStore(storeId);
  if (store?.status !== "ACTIVE") {
    throw new ApiError(404, "NOT_FOUND", "Store was not found.");
  }
  return store;
}

/**
 * A store's public catalog: only its active products, for anyone, signed
 * in or not. Drafts and archived products never appear here.
 */
export async function listCatalog(
  storeId: string,
  query: ListCatalogProductsQuery,
): Promise<CatalogPageResponse> {
  const store = await publicStore(storeId);
  const q = query.q ?? "";
  let result: Awaited<ReturnType<typeof searchStoreProducts>>;
  try {
    result = await searchStoreProducts({
      q,
      storeId: store.id,
      categoryId: query.categoryId,
      sort: query.sort ?? (q ? "relevance" : "name"),
      page: query.page,
      pageSize: query.pageSize,
    });
  } catch (error) {
    console.error(
      "Product search failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    throw new ApiError(
      503,
      "SEARCH_UNAVAILABLE",
      "Product search is unavailable. Try again shortly.",
    );
  }
  return {
    items: result.hits.map((hit) => ({
      id: hit.id,
      name: hit.name,
      price: hit.price,
      currency: hit.currency as CatalogProductResponse["currency"],
      imageUrl: hit.imageUrl,
      categoryId: hit.categoryId,
      soldOut: hit.soldOut,
    })),
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
    facets: { total: result.allTotal, categories: result.categoryCounts },
  };
}

function toSearchProduct(hit: {
  id: string;
  name: string;
  price: number | null;
  currency: string | null;
  imageUrl: string | null;
  categoryName: string | null;
  storeName: string;
  storeSlug: string;
  soldOut: boolean;
}): SearchProductResponse {
  return {
    id: hit.id,
    name: hit.name,
    price: hit.price,
    currency:
      hit.currency === "NIO" || hit.currency === "USD" ? hit.currency : null,
    imageUrl: hit.imageUrl,
    categoryName: hit.categoryName,
    storeName: hit.storeName,
    storeSlug: hit.storeSlug,
    soldOut: hit.soldOut,
  };
}

/** Public products from every store. A failure to reach search is a 503. */
export async function searchCatalog(
  query: SearchProductsQuery,
): Promise<SearchPageResponse> {
  const q = query.q ?? "";
  try {
    const result = await searchProducts({
      q,
      categoryName: query.category,
      storeCategoryId: query.storeCategory,
      priceMin: query.priceMin,
      priceMax: query.priceMax,
      sort: query.sort ?? (q ? "relevance" : "name"),
      page: query.page,
      pageSize: query.pageSize,
    });
    return {
      items: result.hits.map(toSearchProduct),
      page: query.page,
      pageSize: query.pageSize,
      total: result.total,
      facets: {
        total: result.allTotal,
        categories: result.categoryCounts,
        price: result.priceBounds,
      },
    };
  } catch (error) {
    console.error(
      "Product search failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    throw new ApiError(
      503,
      "SEARCH_UNAVAILABLE",
      "Product search is unavailable. Try again shortly.",
    );
  }
}

/** The first 10 public products matching `q`, for the navbar preview. */
export async function suggestCatalog(
  q: string,
): Promise<SearchProductResponse[]> {
  try {
    return (await suggestProducts(q, 10)).map(toSearchProduct);
  } catch (error) {
    console.error(
      "Product search failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    throw new ApiError(
      503,
      "SEARCH_UNAVAILABLE",
      "Product search is unavailable. Try again shortly.",
    );
  }
}

/**
 * One product's public page, for anyone: only an active, undeleted product
 * of a store that is not deleted. Anything else is a `404`, so drafts and
 * archived products are indistinguishable from missing ones.
 */
export async function getPublicProduct(
  productId: string,
): Promise<PublicProductResponse> {
  const product = await findProduct(productId);
  const store =
    product?.status === "ACTIVE"
      ? await findActiveStore(product.storeId)
      : null;
  if (!product || store?.status !== "ACTIVE") {
    throw new ApiError(404, "NOT_FOUND", "Product was not found.");
  }
  const [images, categoryNames, variants] = await Promise.all([
    listProductImages(product.id),
    findCategoryNames([product.categoryId]),
    listProductVariants(product.id),
  ]);
  const categoryName = product.categoryId
    ? categoryNames.get(product.categoryId)
    : undefined;
  return {
    id: product.id,
    name: product.name,
    description: product.description,
    price: product.price,
    currency: product.currency,
    images:
      images.length > 0 ? images : product.imageUrl ? [product.imageUrl] : [],
    soldOut:
      variants.length > 0
        ? variants.every(variantSoldOut)
        : product.stock === 0,
    variants: variants.map((variant) => ({
      id: variant.id,
      name: variant.name,
      price: variant.price ?? product.price,
      soldOut: variantSoldOut(variant),
    })),
    avgRating: product.avgRating,
    reviewCount: product.reviewCount,
    category:
      product.categoryId && categoryName
        ? { id: product.categoryId, name: categoryName }
        : null,
    store: {
      id: store.id,
      name: store.name,
      slug: store.slug,
      avgRating: store.avgRating,
      reviewCount: store.reviewCount,
      description: store.description,
      logoUrl: store.logoUrl,
      whatsapp: store.whatsapp,
      phone: store.phone,
      email: store.email,
    },
  };
}

/** The categories of a store's public catalog that have active products. */
export async function listCatalogCategoriesOf(
  storeId: string,
): Promise<CatalogCategoryResponse[]> {
  const store = await publicStore(storeId);
  return listCatalogCategories(store.id);
}

export async function createProduct(
  actor: AuthUser,
  storeId: string,
  input: CreateProductInput,
): Promise<ProductDetailResponse> {
  const store = await managedStore(actor, storeId);
  input = inStoreCurrency(input, store.currency);
  checkProductRules(input);
  await checkImageUrls(actor, store.id, input.images);
  await checkCategory(store.id, input.categoryId);
  if (input.sku && (await skuTaken(store.id, input.sku))) {
    throw skuConflict();
  }

  checkVariantIds(input.variants, []);
  await checkProductListsLimit(
    store.ownerUserId,
    { images: input.images.length, variants: input.variants.length },
    { images: 0, variants: 0 },
  );
  await checkProductLimit(store.id, store.ownerUserId, 1);

  const { images, variants, ...values } = input;
  try {
    const saved = await insertProduct(
      store.id,
      // With variants, each one keeps its own stock.
      variants.length > 0 ? { ...values, stock: null } : values,
      images,
      variants,
    );
    return toDetail(saved.row, images, saved.variants);
  } catch (error) {
    // Another product took the SKU between the check and the insert.
    if (isUniqueViolation(error)) {
      throw skuConflict();
    }
    throw error;
  }
}

export async function getProduct(
  actor: AuthUser,
  productId: string,
): Promise<ProductDetailResponse> {
  const product = await managedProduct(actor, productId);
  const [images, variants] = await Promise.all([
    listProductImages(product.id),
    listProductVariants(product.id),
  ]);
  return toDetail(product, images, variants);
}

export async function updateProduct(
  actor: AuthUser,
  productId: string,
  input: UpdateProductInput,
): Promise<ProductDetailResponse> {
  const current = await managedProduct(actor, productId);
  const store = await findActiveStore(current.storeId);
  if (!store) {
    throw new ApiError(404, "NOT_FOUND", "Product was not found.");
  }
  const { images, variants, ...values } = inStoreCurrency(
    input,
    store.currency,
  );

  checkProductRules({
    price: values.price !== undefined ? values.price : current.price,
    currency:
      values.currency !== undefined ? values.currency : current.currency,
    status: values.status ?? current.status,
  });
  if (images) {
    await checkImageUrls(
      actor,
      current.storeId,
      images,
      await listProductImages(current.id),
    );
  }
  await checkCategory(current.storeId, values.categoryId);
  if (values.sku && (await skuTaken(current.storeId, values.sku, current.id))) {
    throw skuConflict();
  }
  const savedVariantIds = await listVariantIds(current.id);
  if (variants) {
    checkVariantIds(variants, savedVariantIds);
  }
  if (images || variants) {
    await checkProductListsLimit(
      store.ownerUserId,
      { images: images?.length, variants: variants?.length },
      {
        images: images ? (await listProductImages(current.id)).length : 0,
        variants: savedVariantIds.length,
      },
    );
  }
  // With variants, each one keeps its own stock.
  const hasVariants =
    variants !== undefined ? variants.length > 0 : savedVariantIds.length > 0;
  if (hasVariants) {
    values.stock = null;
  }

  let saved: Awaited<ReturnType<typeof updateProductRow>>;
  try {
    saved = await updateProductRow(current.id, values, images, variants);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw skuConflict();
    }
    throw error;
  }
  if (!saved) {
    throw new ApiError(404, "NOT_FOUND", "Product was not found.");
  }
  const { row } = saved;
  return toDetail(
    row,
    images ?? (await listProductImages(row.id)),
    saved.variants ?? (await listProductVariants(row.id)),
  );
}

/** Soft-deletes a product. Its images stay in storage. */
export async function deleteProduct(
  actor: AuthUser,
  productId: string,
): Promise<{ id: string }> {
  const product = await managedProduct(actor, productId);
  if (!(await softDeleteProduct(product.id))) {
    throw new ApiError(404, "NOT_FOUND", "Product was not found.");
  }
  return { id: product.id };
}
