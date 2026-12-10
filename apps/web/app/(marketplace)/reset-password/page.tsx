import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/reset-password-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Nueva contraseña · Chatel",
};

export default function ResetPasswordPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <Card className="w-full max-w-md rounded-3xl border border-brand-line">
        <CardHeader className="text-center">
          <CardTitle>
            <h1 className="font-serif text-4xl">Nueva contraseña</h1>
          </CardTitle>
          <CardDescription>
            Elegí una contraseña de al menos 8 caracteres.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<p className="text-center text-sm">Cargando…</p>}>
            <ResetPasswordForm />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}
