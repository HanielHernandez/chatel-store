import type { Metadata } from "next";
import { PageHeader } from "@/components/dashboard/page-header";
import { NewProductView } from "@/components/product-editor";

export const metadata: Metadata = {
  title: "Nuevo producto · Chatel",
};

export default function NewProductPage() {
  return (
    <section className="space-y-6">
      <PageHeader title="Nuevo producto" />
      <NewProductView />
    </section>
  );
}
