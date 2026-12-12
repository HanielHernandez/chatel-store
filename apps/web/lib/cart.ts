"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ProductCurrency } from "@/lib/products";

/** One line in the browser cart. The same product adds to its quantity. */
export type CartItem = {
  productId: string;
  name: string;
  price: number | null;
  currency: ProductCurrency | null;
  imageUrl: string | null;
  storeId: string;
  storeName: string;
  storeSlug: string;
  quantity: number;
};

type CartState = {
  items: CartItem[];
  /** False, leaving the cart as it was, when it holds another store's products. */
  addItem: (item: Omit<CartItem, "quantity">, quantity: number) => boolean;
  clear: () => void;
  setQuantity: (productId: string, quantity: number) => void;
  removeItem: (productId: string) => void;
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
        set((state) => {
          const existing = state.items.find(
            (entry) => entry.productId === item.productId,
          );
          if (!existing) {
            return { items: [...state.items, { ...item, quantity: amount }] };
          }
          return {
            items: state.items.map((entry) =>
              entry.productId === item.productId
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
      setQuantity: (productId, quantity) => {
        const amount = clampQuantity(quantity);
        set((state) => ({
          items: state.items.map((entry) =>
            entry.productId === productId
              ? { ...entry, quantity: amount }
              : entry,
          ),
        }));
      },
      removeItem: (productId) => {
        set((state) => ({
          items: state.items.filter((entry) => entry.productId !== productId),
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
