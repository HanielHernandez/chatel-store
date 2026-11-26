import type { Metadata } from "next";
import { DashboardPlaceholder } from "@/components/dashboard-placeholder";

export const metadata: Metadata = {
  title: "Agregar tienda · Chatel",
};

export default function StoresPage() {
  return (
    <DashboardPlaceholder
      title="Agregar tienda"
      description="Acá vas a crear y revisar las tiendas del marketplace."
    />
  );
}
