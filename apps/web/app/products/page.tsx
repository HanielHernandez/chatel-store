import type { Metadata } from "next";
import { Suspense } from "react";
import { ProductSearch } from "@/components/product-search";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  title: "Productos · Chatel",
  description: "Buscá productos de las tiendas de Chatel.",
};

export default function ProductsSearchPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-4 py-8">
        <Suspense
          fallback={
            <p className="text-sm text-muted-foreground">Buscando productos…</p>
          }
        >
          <ProductSearch />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}
