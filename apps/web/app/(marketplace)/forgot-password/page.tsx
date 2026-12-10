import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/forgot-password-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Olvidé mi contraseña · Chatel",
};

export default function ForgotPasswordPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <Card className="w-full max-w-md rounded-3xl border border-brand-line">
        <CardHeader className="text-center">
          <CardTitle>
            <h1 className="font-serif text-4xl">Olvidé mi contraseña</h1>
          </CardTitle>
          <CardDescription>
            Escribí el correo de tu cuenta y te enviamos un enlace para elegir
            una contraseña nueva.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ForgotPasswordForm />
        </CardContent>
      </Card>
    </main>
  );
}
