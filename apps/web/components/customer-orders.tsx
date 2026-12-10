"use client";

import { ShoppingBag } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

/**
 * The customer's own order history. Orders do not exist in the API yet, so
 * this shows the empty history until an orders endpoint scoped to the
 * signed-in customer is added.
 */
export function CustomerOrders() {
  return (
    <section className="space-y-6">
      <div>
        <h1 className="font-serif text-4xl">Mis pedidos</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          El historial de los pedidos que hiciste en Chatel.
        </p>
      </div>
      <div className="flex flex-col items-center gap-4 rounded-3xl border border-dashed border-brand-line px-6 py-12 text-center">
        <ShoppingBag aria-hidden="true" className="size-8 text-brand" />
        <p className="text-sm text-muted-foreground">
          Todavía no hiciste pedidos.
        </p>
        <Link
          href="/"
          className={buttonVariants({ className: "rounded-full" })}
        >
          Explorar tiendas
        </Link>
      </div>
    </section>
  );
}
