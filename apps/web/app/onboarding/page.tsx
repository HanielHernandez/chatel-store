import type { Metadata } from "next";
import { Suspense } from "react";
import { OwnerOnboarding } from "@/components/owner-onboarding";

export const metadata: Metadata = {
  title: "Crear tienda · Chatel",
};

export default function OnboardingPage() {
  return (
    <Suspense fallback={<p className="p-8 text-sm">Cargando invitación…</p>}>
      <OwnerOnboarding />
    </Suspense>
  );
}
