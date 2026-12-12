import type { Metadata } from "next";
import { ProductsView } from "@/components/products-view";

export const metadata: Metadata = {
  title: "Productos · Chatel",
};

export default function ProductsPage() {
  return <ProductsView />;
}
