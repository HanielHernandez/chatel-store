"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AdminOrders } from "@/components/admin-orders";
import { CustomerOrders } from "@/components/customer-orders";
import { PageHeader } from "@/components/dashboard/page-header";
import { StoreFilter } from "@/components/dashboard/store-filter";
import { OrderBoard } from "@/components/order-board";
import { listMyStores, type StoreRecord } from "@/lib/catalog";
import { getOrder } from "@/lib/orders";
import { isAdminRole, isCustomerOnly } from "@/lib/roles";
import { useSessionStore } from "@/lib/session";

export function StoreOrders({ orderId }: { orderId?: string }) {
  const router = useRouter();
  const user = useSessionStore((state) => state.user);
  const admin = user ? isAdminRole(user.role) : false;
  const customer = user ? isCustomerOnly(user.role) : false;
  const [stores, setStores] = useState<StoreRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [storeId, setStoreId] = useState<string | null>(null);
  // The store of the order in the URL, once known: its board opens that order.
  const [linkedStoreId, setLinkedStoreId] = useState<string | null>(null);
  const [linkChecked, setLinkChecked] = useState(!orderId);
  const selected = stores?.find((store) => store.id === storeId) ?? stores?.[0];

  // A customer's order has its own page.
  useEffect(() => {
    if (customer && orderId) {
      router.replace(`/orders/${encodeURIComponent(orderId)}`);
    }
  }, [customer, orderId, router]);

  useEffect(() => {
    if (!orderId || !user || admin || customer) {
      return;
    }
    let active = true;
    getOrder(orderId)
      .then((order) => {
        if (active) {
          setLinkedStoreId(order.store.id);
          setStoreId(order.store.id);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLinkChecked(true);
      });
    return () => {
      active = false;
    };
  }, [admin, customer, orderId, user]);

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
    return orderId ? null : <CustomerOrders />;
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
      {linkChecked && orderId && !linkedStoreId && stores?.length ? (
        <p role="alert" className="text-sm text-destructive">
          No encontramos ese pedido en tus tiendas.
        </p>
      ) : null}
      {selected && linkChecked ? (
        <OrderBoard
          key={selected.id}
          storeId={selected.id}
          openOrderId={selected.id === linkedStoreId ? (orderId ?? null) : null}
        />
      ) : null}
    </section>
  );
}
