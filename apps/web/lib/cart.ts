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
  addItem: (item: Omit<CartItem, "quantity">, quantity: number) => void;
};

const maxQuantity = 99;

export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      addItem: (item, quantity) => {
        const amount = Math.min(
          maxQuantity,
          Math.max(1, Math.trunc(quantity) || 1),
        );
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
                    quantity: Math.min(maxQuantity, entry.quantity + amount),
                  }
                : entry,
            ),
          };
        });
      },
    }),
    { name: "chatel-cart" },
  ),
);

export function cartItemCount(items: CartItem[]): number {
  return items.reduce((total, item) => total + item.quantity, 0);
}
