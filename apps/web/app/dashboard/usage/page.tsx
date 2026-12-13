import type { Metadata } from "next";
import { StoreUsageView } from "@/components/store-usage";

export const metadata: Metadata = {
  title: "Uso del plan · Chatel",
};

export default function UsagePage() {
  return <StoreUsageView />;
}
