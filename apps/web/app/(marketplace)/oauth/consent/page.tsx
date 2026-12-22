import type { Metadata } from "next";
import { Suspense } from "react";
import { ConsentForm } from "@/components/consent-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Conectar asistente · Chatel",
  robots: { index: false },
};

export default function ConsentPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <Card className="w-full max-w-md rounded-3xl border border-brand-line">
        <CardHeader className="text-center">
          <CardTitle>
            <h1 className="font-serif text-4xl">Conectar asistente</h1>
          </CardTitle>
          <CardDescription>
            Revisá quién pide acceso antes de permitirlo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<p className="text-center text-sm">Cargando…</p>}>
            <ConsentForm />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}
