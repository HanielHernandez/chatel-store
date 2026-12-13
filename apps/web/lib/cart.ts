"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ProductCurrency } from "@/lib/products";

/**
 * One line in the browser cart. The same product (and variant) adds to its
 * quantity; each variant of a product is its own line.
 */
export type CartItem = {
  productId: string;
  /** The chosen variant; null (or missing, in older carts) when none. */
  variantId?: string | null;
  variantName?: string | null;
  /** The product's name, with the variant's in parentheses when it has one. */
  name: string;
  price: number | null;
  currency: ProductCurrency | null;
  imageUrl: string | null;
  storeId: string;
  storeName: string;
  storeSlug: string;
  quantity: number;
};

/** What tells two cart lines apart: the product and its variant. */
export function cartLineKey(item: {
  productId: string;
  variantId?: string | null;
}): string {
  return `${item.productId}:${item.variantId ?? ""}`;
}

type CartState = {
  items: CartItem[];
  /** False, leaving the cart as it was, when it holds another store's products. */
  addItem: (item: Omit<CartItem, "quantity">, quantity: number) => boolean;
  clear: () => void;
  /** `key` is the line's `cartLineKey`. */
  setQuantity: (key: string, quantity: number) => void;
  removeItem: (key: string) => void;
};

export const maxCartQuantity = 99;

function clampQuantity(quantity: number): number {
  return Math.min(maxCartQuantity, Math.max(1, Math.trunc(quantity) || 1));
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      addItem: (item, quantity) => {
        // A cart is one order, and an order belongs to one store.
        if (otherCartStore(get().items, item.storeId)) {
          return false;
        }
        const amount = clampQuantity(quantity);
        const key = cartLineKey(item);
        set((state) => {
          const existing = state.items.find(
            (entry) => cartLineKey(entry) === key,
          );
          if (!existing) {
            return { items: [...state.items, { ...item, quantity: amount }] };
          }
          return {
            items: state.items.map((entry) =>
              cartLineKey(entry) === key
                ? {
                    ...entry,
                    ...item,
                    quantity: clampQuantity(entry.quantity + amount),
                  }
                : entry,
            ),
          };
        });
        return true;
      },
      clear: () => set({ items: [] }),
      setQuantity: (key, quantity) => {
        const amount = clampQuantity(quantity);
        set((state) => ({
          items: state.items.map((entry) =>
            cartLineKey(entry) === key ? { ...entry, quantity: amount } : entry,
          ),
        }));
      },
      removeItem: (key) => {
        set((state) => ({
          items: state.items.filter((entry) => cartLineKey(entry) !== key),
        }));
      },
    }),
    { name: "chatel-cart" },
  ),
);

// Another tab changed the cart (it placed the order, say): read it again, so
// this tab does not show, or save back, what is no longer there.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === useCartStore.persist.getOptions().name) {
      void useCartStore.persist.rehydrate();
    }
  });
}

/** The name of a store in the cart other than `storeId`, or null. */
export function otherCartStore(
  items: CartItem[],
  storeId: string,
): string | null {
  return items.find((item) => item.storeId !== storeId)?.storeName ?? null;
}

export function cartItemCount(items: CartItem[]): number {
  return items.reduce((total, item) => total + item.quantity, 0);
}

/** The cart's lines grouped by store, in the order each store was added. */
export type CartStoreGroup = {
  storeId: string;
  storeName: string;
  storeSlug: string;
  items: CartItem[];
};

export function groupCartByStore(items: CartItem[]): CartStoreGroup[] {
  const groups = new Map<string, CartStoreGroup>();
  for (const item of items) {
    const group = groups.get(item.storeId);
    if (group) {
      group.items.push(item);
    } else {
      groups.set(item.storeId, {
        storeId: item.storeId,
        storeName: item.storeName,
        storeSlug: item.storeSlug,
        items: [item],
      });
    }
  }
  return [...groups.values()];
}

/**
 * Totals by currency, since córdobas and dollars cannot be added together.
 * Lines without a price are counted in `unpriced` and left out of the sums.
 */
export type CartTotals = {
  amounts: { currency: ProductCurrency | null; amount: number }[];
  unpriced: number;
};

export function cartTotals(items: CartItem[]): CartTotals {
  const sums = new Map<ProductCurrency | null, number>();
  let unpriced = 0;
  for (const item of items) {
    if (item.price === null) {
      unpriced += 1;
      continue;
    }
    sums.set(
      item.currency,
      (sums.get(item.currency) ?? 0) + item.price * item.quantity,
    );
  }
  return {
    amounts: [...sums.entries()].map(([currency, amount]) => ({
      currency,
      amount,
    })),
    unpriced,
  };
}
