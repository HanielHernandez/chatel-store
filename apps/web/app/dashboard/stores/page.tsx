import type { Metadata } from "next";
import { StoresManager } from "@/components/stores-manager";

export const metadata: Metadata = {
  title: "Tiendas · Chatel",
};

export default function StoresPage() {
  return <StoresManager />;
}
