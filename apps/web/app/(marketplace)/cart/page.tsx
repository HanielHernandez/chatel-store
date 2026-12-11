import type { Metadata } from "next";
import { CartView } from "@/components/cart-view";

export const metadata: Metadata = {
  title: "Tu carrito · Chatel",
  robots: { index: false },
};

export default function CartPage() {
  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-4 pt-6 pb-16 sm:pt-8">
      <CartView />
    </main>
  );
}
