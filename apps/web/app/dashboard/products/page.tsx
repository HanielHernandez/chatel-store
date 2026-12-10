import { Plus, Tags, Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ProductList } from "@/components/product-list";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Productos · Chatel",
};

export default function ProductsPage() {
  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-4xl">Productos</h1>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/dashboard/products/categories"
            className={cn(
              buttonVariants({ variant: "outline" }),
              "h-11 rounded-full bg-white px-5",
            )}
          >
            <Tags aria-hidden="true" />
            Categorías
          </Link>
          <Link
            href="/dashboard/products/import"
            className={cn(
              buttonVariants({ variant: "outline" }),
              "h-11 rounded-full bg-white px-5",
            )}
          >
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
        </div>
      </div>
      <ProductList
        emptyAction={
          <Link
            href="/dashboard/products/import"
            className={cn(
              buttonVariants({ variant: "outline" }),
              "mt-1 h-10 rounded-full bg-white px-5",
            )}
          >
            Importar mi catálogo
          </Link>
        }
      />
    </section>
  );
}
