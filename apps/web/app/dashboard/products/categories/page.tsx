import type { Metadata } from "next";
import Link from "next/link";
import { ProductCategoriesManager } from "@/components/product-categories-manager";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Categorías de productos · Chatel",
};

export default function ProductCategoriesPage() {
  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-serif text-4xl">Categorías</h1>
          <p className="text-muted-foreground">
            Agrupá tus productos, por ejemplo Bebidas o Postres.
          </p>
        </div>
        <Link
          href="/dashboard/products"
          className={cn(
            buttonVariants({ variant: "outline" }),
            "h-11 rounded-full bg-white px-5",
          )}
        >
          Volver a productos
        </Link>
      </div>
      <ProductCategoriesManager />
    </section>
  );
}
