import type { Metadata } from "next";
import { Suspense } from "react";
import { OrderInvoice } from "@/components/order-invoice";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = {
  title: "Detalle del pedido · Chatel",
  robots: { index: false },
};

async function Invoice({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  return <OrderInvoice orderId={orderId} />;
}

export default function OrderDetailPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 pt-6 pb-16 sm:pt-8">
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-3xl" />}>
        <Invoice params={params} />
      </Suspense>
    </main>
  );
}
