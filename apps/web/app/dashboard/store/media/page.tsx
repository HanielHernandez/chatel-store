import type { Metadata } from "next";
import { StoreMedia } from "@/components/store-media";

export const metadata: Metadata = {
  title: "Imágenes · Chatel",
};

export default function StoreMediaPage() {
  return <StoreMedia />;
}
