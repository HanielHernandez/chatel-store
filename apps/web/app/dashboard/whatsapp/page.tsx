import type { Metadata } from "next";
import { WhatsAppInboxView } from "@/components/whatsapp-inbox";

export const metadata: Metadata = {
  title: "WhatsApp · Chatel",
};

export default function WhatsAppPage() {
  return <WhatsAppInboxView />;
}
