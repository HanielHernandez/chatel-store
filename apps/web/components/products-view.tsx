"use client";

import { Plus, Tags, Upload } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/dashboard/page-header";
import { ProductsUsageMeter, useStoreUsage } from "@/components/plan-usage";
import { ProductList } from "@/components/product-list";
import { buttonVariants } from "@/components/ui/button";
import { listMyStores } from "@/lib/catalog";
import { atLimit } from "@/lib/plans";
import { isAdminRole } from "@/lib/roles";
import { useSessionStore } from "@/lib/session";
import { cn } from "@/lib/utils";

const outline = cn(
  buttonVariants({ variant: "outline" }),
  "h-11 rounded-full bg-white px-5",
);

/**
 * The products page. An admin reviews every store's products; adding and
 * importing act on the owner's own store, so only owners see them.
 */
export function ProductsView() {
  const user = useSessionStore((state) => state.user);
  const admin = user ? isAdminRole(user.role) : false;
  // The owner's plan usage, for their (first) store.
  const [ownStoreId, setOwnStoreId] = useState<string | null>(null);
  useEffect(() => {
    if (!user || admin) {
      return;
    }
    listMyStores()
      .then((stores) => setOwnStoreId(stores[0]?.id ?? null))
      .catch(() => undefined);
  }, [user, admin]);
  const { usage } = useStoreUsage(ownStoreId);
  const productsFull = usage
    ? atLimit(usage.usage.products, usage.plan.limits.maxProducts)
    : false;
  const importsFull = usage
    ? atLimit(
        usage.usage.importsThisMonth,
        usage.plan.limits.maxImportsPerMonth,
      )
    : false;

  if (!user) {
    return null;
  }

  return (
    <section className="space-y-6">
      <PageHeader
        title="Productos"
        description={admin ? "Los productos de todas las tiendas." : undefined}
        meter={!admin && usage ? <ProductsUsageMeter usage={usage} /> : null}
        actions={
          admin ? null : (
            <>
              <Link
                href="/dashboard/products/categories"
                className={outline}
                data-tour="product-categories"
              >
                <Tags aria-hidden="true" />
                Categorías
              </Link>
              <Link
                href="/dashboard/products/import"
                data-tour="product-import"
                className={cn(
                  outline,
                  (importsFull || productsFull) && "opacity-60",
                )}
                title={
                  productsFull
                    ? "Llegaste al máximo de productos de tu plan."
                    : importsFull
                      ? "Ya usaste las importaciones de este mes."
                      : undefined
                }
              >
                <Upload aria-hidden="true" />
                Importar productos
              </Link>
              {productsFull ? (
                <span
                  data-tour="product-new"
                  aria-disabled="true"
                  title="Llegaste al máximo de productos de tu plan."
                  className={cn(
                    buttonVariants(),
                    "pointer-events-none h-11 rounded-full px-5 opacity-50",
                  )}
                >
                  <Plus aria-hidden="true" />
                  Nuevo producto
                </span>
              ) : (
                <Link
                  href="/dashboard/products/new"
                  data-tour="product-new"
                  className={cn(buttonVariants(), "h-11 rounded-full px-5")}
                >
                  <Plus aria-hidden="true" />
                  Nuevo producto
                </Link>
              )}
            </>
          )
        }
      />
      <ProductList
        admin={admin}
        emptyAction={
          <Link
            href="/dashboard/products/import"
            className={cn(outline, "mt-1 h-10")}
          >
            Importar mi catálogo
          </Link>
        }
      />
    </section>
  );
}
