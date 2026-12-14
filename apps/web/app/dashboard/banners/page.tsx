import type { Metadata } from "next";
import { SiteContentManager } from "@/components/site-content-manager";

export const metadata: Metadata = {
  title: "Contenido del sitio · Chatel",
};

export default function BannersPage() {
  return <SiteContentManager />;
}
