import type { Metadata } from "next";
import { MyOrders } from "@/components/my-orders";

export const metadata: Metadata = {
  title: "Mis pedidos · Chatel",
  robots: { index: false },
};

export default function OrdersPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 pt-6 pb-16 sm:pt-8">
      <MyOrders />
    </main>
  );
}
