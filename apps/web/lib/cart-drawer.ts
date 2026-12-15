"use client";

import { create } from "zustand";

/**
 * The cart's side panel. It opens when a product is added to the cart, and
 * shows that product on top, as "Agregado al carrito". Not saved: a reload
 * starts with it closed.
 */
type CartDrawerState = {
  open: boolean;
  /** The `cartLineKey` of the line just added, shown first in the panel. */
  addedKey: string | null;
  /** How many units were just added. */
  addedQuantity: number;
  showAdded: (key: string, quantity: number) => void;
  setOpen: (open: boolean) => void;
};

export const useCartDrawer = create<CartDrawerState>()((set) => ({
  open: false,
  addedKey: null,
  addedQuantity: 0,
  showAdded: (key, quantity) =>
    set({ open: true, addedKey: key, addedQuantity: quantity }),
  setOpen: (open) => set(open ? { open } : { open, addedKey: null }),
}));
