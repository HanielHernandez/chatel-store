import type { Metadata } from "next";
import { Suspense } from "react";
import { PublicStore } from "@/components/public-store";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  title: "Tienda · Chatel",
};

export default function StorePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-4 py-8">
        <Suspense
          fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}
        >
          <StoreRoute params={params} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

async function StoreRoute({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <PublicStore slug={slug} />;
}
