import type { Metadata } from "next";
import { StoreOrders } from "@/components/store-orders";

export const metadata: Metadata = {
  title: "Pedido · Chatel",
  robots: { index: false },
};

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const { orderId } = await params;
  return <StoreOrders orderId={orderId} />;
}
