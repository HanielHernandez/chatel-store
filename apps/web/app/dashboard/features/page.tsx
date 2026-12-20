import type { Metadata } from "next";
import { FeatureFlagsManager } from "@/components/feature-flags-manager";

export const metadata: Metadata = {
  title: "Funciones · Chatel",
};

export default function FeaturesPage() {
  return <FeatureFlagsManager />;
}
