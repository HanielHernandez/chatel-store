import type { Metadata } from "next";
import { ImportUploader } from "@/components/import-uploader";

export const metadata: Metadata = {
  title: "Importar productos · Chatel",
};

export default function ImportProductsPage() {
  return (
    <section className="space-y-6">
      <div className="space-y-2">
        <h1 className="font-serif text-4xl">Importar productos</h1>
        <p className="max-w-2xl text-muted-foreground">
          Subí tu catálogo como hoja de cálculo o como fotos. Leemos los
          productos, vos los revisás y corregís, y recién cuando confirmás se
          guardan en tu tienda.
        </p>
      </div>
      <ImportUploader />
    </section>
  );
}
