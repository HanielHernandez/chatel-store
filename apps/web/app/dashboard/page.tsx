import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardHome } from "@/components/dashboard-home";

export const metadata: Metadata = {
  title: "Resumen · Chatel",
};

export default function DashboardPage() {
  return (
    <Suspense fallback={<p className="text-sm">Cargando…</p>}>
      <DashboardHome />
    </Suspense>
  );
}
