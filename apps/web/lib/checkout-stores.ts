"use client";

import { useEffect, useState } from "react";
import { getStoreBySlug, type StoreRecord } from "@/lib/catalog";

export type CheckoutStores = {
  bySlug: Map<string, StoreRecord>;
  loading: boolean;
};

/**
 * The cart's stores, for their payment methods and delivery fee. One that
 * can't be read is left out; the API still checks the order.
 */
export function useCheckoutStores(slugs: string[]): CheckoutStores {
  const key = [...slugs].sort().join(",");
  const [loaded, setLoaded] = useState<{
    key: string;
    bySlug: Map<string, StoreRecord>;
  }>({ key: "", bySlug: new Map() });

  useEffect(() => {
    let active = true;
    const wanted = key ? key.split(",") : [];
    Promise.allSettled(wanted.map((slug) => getStoreBySlug(slug))).then(
      (results) => {
        if (!active) {
          return;
        }
        const bySlug = new Map<string, StoreRecord>();
        results.forEach((result, index) => {
          const slug = wanted[index];
          if (slug && result.status === "fulfilled") {
            bySlug.set(slug, result.value);
          }
        });
        setLoaded({ key, bySlug });
      },
    );
    return () => {
      active = false;
    };
  }, [key]);

  return { bySlug: loaded.bySlug, loading: loaded.key !== key };
}
