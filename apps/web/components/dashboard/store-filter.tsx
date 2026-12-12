"use client";

import { useEffect, useState } from "react";
import { allValue, FilterSelect } from "@/components/dashboard/filters";
import { listAllStores, listMyStores, type StoreRecord } from "@/lib/catalog";

/**
 * The stores a user can filter by: every store for an admin, their own for
 * an owner. Null while loading.
 */
export function useStoreOptions(admin: boolean) {
  const [stores, setStores] = useState<StoreRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (admin ? listAllStores() : listMyStores())
      .then((items) => {
        if (active) {
          setStores(items);
          setError(null);
        }
      })
      .catch(() => {
        if (active) {
          setError("No se pudieron cargar las tiendas.");
        }
      });
    return () => {
      active = false;
    };
  }, [admin]);

  return { stores, error };
}

/** Picks a store. With `withAll`, also every store at once. */
export function StoreFilter({
  stores,
  value,
  onChange,
  withAll,
}: {
  stores: StoreRecord[];
  value: string;
  onChange: (storeId: string) => void;
  withAll?: boolean;
}) {
  return (
    <FilterSelect
      label="Tienda"
      value={value}
      onChange={onChange}
      options={[
        ...(withAll ? [{ value: allValue, label: "Todas las tiendas" }] : []),
        ...stores.map((store) => ({ value: store.id, label: store.name })),
      ]}
    />
  );
}
