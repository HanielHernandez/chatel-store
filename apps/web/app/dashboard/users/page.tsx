import type { Metadata } from "next";
import { DashboardPlaceholder } from "@/components/dashboard-placeholder";

export const metadata: Metadata = {
  title: "Usuarios · Chatel",
};

export default function UsersPage() {
  return (
    <DashboardPlaceholder
      title="Usuarios"
      description="Acá vas a administrar las cuentas de clientes y comercios."
    />
  );
}
