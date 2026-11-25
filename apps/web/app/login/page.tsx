import type { Metadata } from "next";
import { LoginForm } from "@/components/login-form";

export const metadata: Metadata = {
  title: "Ingresar · Chatel",
};

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <section className="w-full max-w-md rounded-3xl border border-brand-line bg-white px-6 py-8 sm:px-8">
        <h1 className="text-center font-serif text-4xl">Ingresar</h1>
        <p className="mt-2 text-center text-sm text-muted-foreground">
          Usá el correo y la contraseña de tu cuenta.
        </p>
        <LoginForm />
      </section>
    </main>
  );
}
