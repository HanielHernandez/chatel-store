import type { Metadata } from "next";
import { SubscriptionsManager } from "@/components/subscriptions-manager";

export const metadata: Metadata = {
  title: "Suscripciones · Chatel",
};

export default function SubscriptionsPage() {
  return <SubscriptionsManager />;
}
