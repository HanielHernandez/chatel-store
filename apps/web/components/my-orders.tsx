"use client";

import Link from "next/link";
import { useEffect } from "react";
import { CustomerOrders } from "@/components/customer-orders";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useSessionStore } from "@/lib/session";

/** The signed-in user's own orders, inside the public site with its navbar. */
export function MyOrders() {
  const status = useSessionStore((state) => state.status);
  const loadSession = useSessionStore((state) => state.loadSession);

  useEffect(() => {
    if (useSessionStore.getState().status === "unknown") {
      void loadSession();
    }
  }, [loadSession]);

  if (status === "unknown") {
    return <Skeleton className="h-48 w-full rounded-3xl" />;
  }

  if (status === "anonymous") {
    return (
      <section className="flex flex-col items-center gap-4 rounded-3xl border border-dashed border-brand-line px-6 py-16 text-center">
        <h1 className="font-serif text-3xl">Mis pedidos</h1>
        <p className="text-sm text-muted-foreground">
          Ingresá para ver los pedidos que hiciste.
        </p>
        <Link
          href="/login?callbackURL=/orders"
          className={buttonVariants({ className: "rounded-full" })}
        >
          Ingresar
        </Link>
      </section>
    );
  }

  return <CustomerOrders />;
}
