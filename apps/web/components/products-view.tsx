"use client";

import { Plus, Tags, Upload } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/dashboard/page-header";
import { ProductList } from "@/components/product-list";
import { buttonVariants } from "@/components/ui/button";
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
  if (!user) {
    return null;
  }
  const admin = isAdminRole(user.role);

  return (
    <section className="space-y-6">
      <PageHeader
        title="Productos"
        description={admin ? "Los productos de todas las tiendas." : undefined}
        actions={
          admin ? null : (
            <>
              <Link href="/dashboard/products/categories" className={outline}>
                <Tags aria-hidden="true" />
                Categorías
              </Link>
              <Link href="/dashboard/products/import" className={outline}>
                <Upload aria-hidden="true" />
                Importar productos
              </Link>
              <Link
                href="/dashboard/products/new"
                className={cn(buttonVariants(), "h-11 rounded-full px-5")}
              >
                <Plus aria-hidden="true" />
                Nuevo producto
              </Link>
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
