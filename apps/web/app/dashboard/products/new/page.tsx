import type { Metadata } from "next";
import { NewProductView } from "@/components/product-editor";

export const metadata: Metadata = {
  title: "Nuevo producto · Chatel",
};

export default function NewProductPage() {
  return (
    <section className="space-y-6">
      <h1 className="font-serif text-4xl">Nuevo producto</h1>
      <NewProductView />
    </section>
  );
}
