import type { Metadata } from "next";
import { DashboardPlaceholder } from "@/components/dashboard-placeholder";

export const metadata: Metadata = {
  title: "Banners · Chatel",
};

export default function BannersPage() {
  return (
    <DashboardPlaceholder
      title="Banners"
      description="Acá vas a publicar los banners del inicio."
    />
  );
}
