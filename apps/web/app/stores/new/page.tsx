import type { Metadata } from "next";
import { StoreForm } from "@/components/store-form";

export const metadata: Metadata = {
  title: "Nueva tienda · Chatel",
};

export default function NewStorePage() {
  return <StoreForm />;
}
