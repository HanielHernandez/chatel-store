import type { Metadata } from "next";
import { StoreOrders } from "@/components/store-orders";

export const metadata: Metadata = {
  title: "Pedidos · Chatel",
};

export default function OrdersPage() {
  return <StoreOrders />;
}
