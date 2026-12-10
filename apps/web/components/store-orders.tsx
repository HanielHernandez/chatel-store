"use client";

import { useEffect, useState } from "react";
import { CustomerOrders } from "@/components/customer-orders";
import { DashboardPlaceholder } from "@/components/dashboard-placeholder";
import { listMyStores, type StoreRecord } from "@/lib/catalog";
import { isAdminRole, isCustomerOnly } from "@/lib/roles";
import { useSessionStore } from "@/lib/session";

export function StoreOrders() {
  const user = useSessionStore((state) => state.user);
  const admin = user ? isAdminRole(user.role) : false;
  const customer = user ? isCustomerOnly(user.role) : false;
  const [stores, setStores] = useState<StoreRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    return (
      <DashboardPlaceholder
        title="Pedidos"
        description="Acá vas a seguir los pedidos que confirman las tiendas."
      />
    );
  }

  const names = stores?.map((store) => store.name).join(", ");

  return (
    <section className="space-y-4">
      <div>
        <h1 className="font-serif text-4xl">Pedidos</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {names
            ? `Solo los pedidos de ${names}.`
            : "Solo los pedidos de tu tienda."}
        </p>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {stores === null && !error ? (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      ) : null}
      {stores ? (
        <p className="text-sm text-muted-foreground">Todavía no hay pedidos.</p>
      ) : null}
    </section>
  );
}
