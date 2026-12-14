import { isAdminRole } from "../../auth/roles.js";
import type { AuthUser } from "../../auth/session.js";
import { ApiError } from "../../http/errors.js";
import { canManageStore } from "../stores/access.js";
import { findActiveStore } from "../stores/repository.js";
import {
  countStoreImportsThisMonth,
  countStoreProducts,
  findDefaultPlan,
  findSubscription,
  largestProductLists,
  listActivePlans,
  type PlanRow,
  storeStorageBytes,
} from "./repository.js";

export type PlanLimits = {
  maxProducts: number | null;
  maxImagesPerProduct: number | null;
  maxVariantsPerProduct: number | null;
  maxStorageBytes: number | null;
  maxImportsPerMonth: number | null;
};

export type PlanResponse = {
  id: string;
  name: string;
  price: number;
  /** The launch price new invitations get, when there is one. */
  discountPrice: number | null;
  currency: string;
  limits: PlanLimits;
};

/** The plan whose limits apply to a store, and the owner's agreed price. */
export type StorePlan = {
  plan: PlanResponse;
  /** What the owner pays per month; null without a subscription. */
  price: number | null;
  /** When the time paid for ends; null without a subscription. */
  paidUntil: string | null;
};

const megabyte = 1024 * 1024;

/** No plan in the database: nothing is limited. */
const unlimited: PlanLimits = {
  maxProducts: null,
  maxImagesPerProduct: null,
  maxVariantsPerProduct: null,
  maxStorageBytes: null,
  maxImportsPerMonth: null,
};

export function toPlanResponse(row: PlanRow): PlanResponse {
  return {
    id: row.id,
    name: row.name,
    price: row.price,
    discountPrice: row.discountPrice,
    currency: row.currency,
    limits: {
      maxProducts: row.maxProducts,
      maxImagesPerProduct: row.maxImagesPerProduct,
      maxVariantsPerProduct: row.maxVariantsPerProduct,
      maxStorageBytes:
        row.maxStorageMb === null ? null : row.maxStorageMb * megabyte,
      maxImportsPerMonth: row.maxImportsPerMonth,
    },
  };
}

/** The price a new subscription to this plan gets today. */
export function currentPrice(plan: PlanRow): number {
  return plan.discountPrice ?? plan.price;
}

/** Plans to pick from when inviting an owner; admins only. */
export async function listPlans(actor: AuthUser): Promise<PlanResponse[]> {
  if (!isAdminRole(actor.role)) {
    throw new ApiError(403, "FORBIDDEN", "You cannot list plans.");
  }
  return (await listActivePlans()).map(toPlanResponse);
}

/**
 * The owner's plan, or the default plan when they have no subscription
 * (an owner an admin created along with a store, say).
 */
export async function planForOwner(ownerUserId: string): Promise<StorePlan> {
  const subscribed = await findSubscription(ownerUserId);
  if (subscribed) {
    return {
      plan: toPlanResponse(subscribed.plan),
      price: subscribed.subscription.price,
      paidUntil: subscribed.subscription.paidUntil.toISOString(),
    };
  }
  const fallback = await findDefaultPlan();
  return {
    plan: fallback
      ? toPlanResponse(fallback)
      : {
          id: "none",
          name: "Sin plan",
          price: 0,
          discountPrice: null,
          currency: "NIO",
          limits: unlimited,
        },
    price: null,
    paidUntil: null,
  };
}

function formatStorage(bytes: number): string {
  if (bytes >= 1024 * megabyte) {
    const gb = bytes / (1024 * megabyte);
    return `${Number.isInteger(gb) ? gb : gb.toFixed(1)} GB`;
  }
  return `${Math.round(bytes / megabyte)} MB`;
}

export type LimitResource =
  | "products"
  | "images"
  | "variants"
  | "storage"
  | "imports";

/**
 * The error for an action the plan doesn't allow. Existing data is never
 * touched: only adding is refused.
 */
export function planLimitError(
  plan: PlanResponse,
  resource: LimitResource,
  limit: number,
  message: string,
): ApiError {
  return new ApiError(409, "PLAN_LIMIT_REACHED", message, {
    plan: plan.id,
    resource,
    limit,
  });
}

/**
 * Refuses adding `adding` products when the store would pass its plan's
 * product limit. Updates to existing products are always allowed.
 */
export async function checkProductLimit(
  storeId: string,
  ownerUserId: string,
  adding: number,
): Promise<void> {
  if (adding <= 0) {
    return;
  }
  const { plan } = await planForOwner(ownerUserId);
  const max = plan.limits.maxProducts;
  if (max === null) {
    return;
  }
  const current = await countStoreProducts(storeId);
  if (current + adding <= max) {
    return;
  }
  const left = Math.max(0, max - current);
  throw planLimitError(
    plan,
    "products",
    max,
    adding === 1 || left === 0
      ? `Tu plan ${plan.name} permite hasta ${max} productos y ya tenés ${current}. Eliminá productos que ya no vendés para agregar nuevos.`
      : `Tu plan ${plan.name} permite hasta ${max} productos: ya tenés ${current} y solo podés agregar ${left} más. Quitá algunos productos nuevos de la importación.`,
  );
}

/**
 * Photos and variants per product. A product already over the limit (saved
 * before the plan) keeps what it has, but can't get more.
 */
export async function checkProductListsLimit(
  ownerUserId: string,
  next: { images?: number; variants?: number },
  current: { images: number; variants: number },
): Promise<void> {
  const { plan } = await planForOwner(ownerUserId);
  const maxImages = plan.limits.maxImagesPerProduct;
  if (
    next.images !== undefined &&
    maxImages !== null &&
    next.images > maxImages &&
    next.images > current.images
  ) {
    throw planLimitError(
      plan,
      "images",
      maxImages,
      `Tu plan ${plan.name} permite hasta ${maxImages} fotos por producto.`,
    );
  }
  const maxVariants = plan.limits.maxVariantsPerProduct;
  if (
    next.variants !== undefined &&
    maxVariants !== null &&
    next.variants > maxVariants &&
    next.variants > current.variants
  ) {
    throw planLimitError(
      plan,
      "variants",
      maxVariants,
      `Tu plan ${plan.name} permite hasta ${maxVariants} variantes por producto.`,
    );
  }
}

/** Refuses an upload that would pass the store's image storage. */
export async function checkStorageLimit(
  storeId: string,
  ownerUserId: string,
  bytes: number,
): Promise<void> {
  const { plan } = await planForOwner(ownerUserId);
  const max = plan.limits.maxStorageBytes;
  if (max === null) {
    return;
  }
  const used = await storeStorageBytes(storeId);
  if (used + bytes <= max) {
    return;
  }
  throw planLimitError(
    plan,
    "storage",
    max,
    `Llegaste al espacio de imágenes de tu plan ${plan.name} (${formatStorage(max)}). Eliminá productos o imágenes que ya no usás para subir nuevas.`,
  );
}

/** Refuses a new import when the store used this month's imports. */
export async function checkImportLimit(
  storeId: string,
  ownerUserId: string,
): Promise<void> {
  const { plan } = await planForOwner(ownerUserId);
  const max = plan.limits.maxImportsPerMonth;
  if (max === null) {
    return;
  }
  if ((await countStoreImportsThisMonth(storeId)) < max) {
    return;
  }
  throw planLimitError(
    plan,
    "imports",
    max,
    `Tu plan ${plan.name} incluye ${max} importaciones por mes y ya las usaste. Podés seguir agregando productos a mano o importar de nuevo el próximo mes.`,
  );
}

export type StoreUsageResponse = {
  plan: PlanResponse;
  /** What the owner pays per month; null without a subscription. */
  price: number | null;
  /** When the time paid for ends; null without a subscription. */
  paidUntil: string | null;
  usage: {
    products: number;
    storageBytes: number;
    importsThisMonth: number;
    /** The most photos one product has. */
    mostImagesOnAProduct: number;
    /** The most variants one product has. */
    mostVariantsOnAProduct: number;
  };
};

/** A store's plan and how much of it it uses, for its owner or an admin. */
export async function getStoreUsage(
  actor: AuthUser,
  storeId: string,
): Promise<StoreUsageResponse> {
  const store = await findActiveStore(storeId);
  if (!store || !canManageStore(actor, store.ownerUserId)) {
    throw new ApiError(404, "NOT_FOUND", "Store was not found.");
  }
  const [
    { plan, price, paidUntil },
    products,
    storageBytes,
    importsThisMonth,
    largest,
  ] = await Promise.all([
    planForOwner(store.ownerUserId),
    countStoreProducts(store.id),
    storeStorageBytes(store.id),
    countStoreImportsThisMonth(store.id),
    largestProductLists(store.id),
  ]);
  return {
    plan,
    price,
    paidUntil,
    usage: {
      products,
      storageBytes,
      importsThisMonth,
      mostImagesOnAProduct: largest.images,
      mostVariantsOnAProduct: largest.variants,
    },
  };
}
