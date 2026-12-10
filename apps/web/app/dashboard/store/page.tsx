import type { Metadata } from "next";
import { StoreDetails } from "@/components/store-details";

export const metadata: Metadata = {
  title: "Mi tienda · Chatel",
};

export default function StoreDetailsPage() {
  return <StoreDetails />;
}
