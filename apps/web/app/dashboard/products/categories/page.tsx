import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/dashboard/page-header";
import { ProductCategoriesManager } from "@/components/product-categories-manager";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Categorías de productos · Chatel",
};

export default function ProductCategoriesPage() {
  return (
    <section className="space-y-6">
      <PageHeader
        title="Categorías"
        description="Agrupá tus productos, por ejemplo Bebidas o Postres. Tus clientes ven las categorías en este orden."
        actions={
          <Link
            href="/dashboard/products"
            className={cn(
              buttonVariants({ variant: "outline" }),
              "h-11 rounded-full bg-white px-5",
            )}
          >
            Volver a productos
          </Link>
        }
      />
      <ProductCategoriesManager />
    </section>
  );
}
