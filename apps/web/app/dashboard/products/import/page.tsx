import type { Metadata } from "next";
import { PageHeader } from "@/components/dashboard/page-header";
import { ImportUploader } from "@/components/import-uploader";

export const metadata: Metadata = {
  title: "Importar productos · Chatel",
};

export default function ImportProductsPage() {
  return (
    <section className="space-y-6">
      <PageHeader
        title="Importar productos"
        description="Subí tu catálogo como hoja de cálculo o como fotos. Leemos los productos, vos los revisás y corregís, y recién cuando confirmás se guardan en tu tienda."
      />
      <ImportUploader />
    </section>
  );
}
