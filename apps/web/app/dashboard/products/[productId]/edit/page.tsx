import type { Metadata } from "next";
import { EditProductView } from "@/components/product-editor";

export const metadata: Metadata = {
  title: "Editar producto · Chatel",
};

export default async function EditProductPage({
  params,
}: {
  params: Promise<{ productId: string }>;
}) {
  const { productId } = await params;
  return (
    <section className="space-y-6">
      <h1 className="font-serif text-4xl">Editar producto</h1>
      <EditProductView productId={productId} />
    </section>
  );
}
