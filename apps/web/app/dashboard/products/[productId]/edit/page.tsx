import type { Metadata } from "next";
import { PageHeader } from "@/components/dashboard/page-header";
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
      <PageHeader title="Editar producto" />
      <EditProductView productId={productId} />
    </section>
  );
}
