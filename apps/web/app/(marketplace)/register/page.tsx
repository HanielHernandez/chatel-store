import type { Metadata } from "next";
import { Suspense } from "react";
import { SignUpForm } from "@/components/sign-up-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Crear cuenta · Chatel",
};

export default function RegisterPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <Card className="w-full max-w-md rounded-3xl border border-brand-line">
        <CardHeader className="text-center">
          <CardTitle>
            <h1 className="font-serif text-4xl">Crear cuenta</h1>
          </CardTitle>
          <CardDescription>
            Creá tu cuenta para hacer pedidos a las tiendas de Chatel.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<p className="text-center text-sm">Cargando…</p>}>
            <SignUpForm />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}
