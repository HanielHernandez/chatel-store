import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Productos · Chatel",
};

export default function ProductsPage() {
  return (
    <section>
      <h1 className="font-serif text-4xl">Productos</h1>
    </section>
  );
}
