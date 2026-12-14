import type { Metadata } from "next";
import { StoreStatsView } from "@/components/store-stats";

export const metadata: Metadata = {
  title: "Estadísticas · Chatel",
};

export default function StatsPage() {
  return <StoreStatsView />;
}
