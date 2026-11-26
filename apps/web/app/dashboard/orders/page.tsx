import type { Metadata } from "next";
import { DashboardPlaceholder } from "@/components/dashboard-placeholder";

export const metadata: Metadata = {
  title: "Pedidos · Chatel",
};

export default function OrdersPage() {
  return (
    <DashboardPlaceholder
      title="Pedidos"
      description="Acá vas a seguir los pedidos que confirman las tiendas."
    />
  );
}
