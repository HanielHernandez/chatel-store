"use client";

import { useEffect, useState } from "react";
import { AdminOrders } from "@/components/admin-orders";
import { CustomerOrders } from "@/components/customer-orders";
import { PageHeader } from "@/components/dashboard/page-header";
import { StoreFilter } from "@/components/dashboard/store-filter";
import { OrderBoard } from "@/components/order-board";
import { listMyStores, type StoreRecord } from "@/lib/catalog";
import { isAdminRole, isCustomerOnly } from "@/lib/roles";
import { useSessionStore } from "@/lib/session";

export function StoreOrders() {
  const user = useSessionStore((state) => state.user);
  const admin = user ? isAdminRole(user.role) : false;
  const customer = user ? isCustomerOnly(user.role) : false;
  const [stores, setStores] = useState<StoreRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [storeId, setStoreId] = useState<string | null>(null);
  const selected = stores?.find((store) => store.id === storeId) ?? stores?.[0];

  useEffect(() => {
    if (!user || admin || customer) {
      return;
    }

    let active = true;
    listMyStores()
      .then((items) => {
        if (active) {
          setStores(items);
          setError(null);
        }
      })
      .catch((caught) => {
        if (active) {
          setError(
            caught instanceof Error
              ? caught.message
              : "No se pudieron cargar los pedidos.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, [admin, customer, user]);

  if (customer) {
    return <CustomerOrders />;
  }

  if (admin) {
    return <AdminOrders />;
  }

  return (
    <section className="space-y-4">
      <PageHeader
        tourId="orders"
        title="Pedidos"
        description="Arrastrá cada pedido a su siguiente etapa o usá los botones."
      />
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {stores === null && !error ? (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      ) : null}
      {stores && stores.length > 1 && selected ? (
        <StoreFilter
          stores={stores}
          value={selected.id}
          onChange={setStoreId}
        />
      ) : null}
      {stores && stores.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Todavía no tenés una tienda.
        </p>
      ) : null}
      {selected ? <OrderBoard key={selected.id} storeId={selected.id} /> : null}
    </section>
  );
}
