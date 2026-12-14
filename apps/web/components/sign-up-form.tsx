"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import { LegalConsentCheckbox } from "@/components/legal-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signUp } from "@/lib/api";
import { callbackParam, safeCallbackPath } from "@/lib/roles";
import { useSessionStore } from "@/lib/session";

const fieldClass = "h-12 rounded-xl bg-brand-cream";

export function SignUpForm() {
  const router = useRouter();
  const callback = safeCallbackPath(useSearchParams().get(callbackParam));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const confirmation = String(form.get("passwordConfirmation") ?? "");
    const acceptTerms = form.get("acceptTerms") === "on";

    if (password !== confirmation) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    if (!acceptTerms) {
      setError(
        "Para crear tu cuenta, aceptá los Términos y condiciones y la Política de privacidad.",
      );
      return;
    }

    setPending(true);
    setError(null);

    try {
      await signUp({ name, email, password, acceptTerms });
      // Read the session back so the role comes from the API.
      await useSessionStore.getState().loadSession();
      router.push(callback ?? "/");
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo crear la cuenta.",
      );
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="name">Nombre</Label>
        <Input
          id="name"
          name="name"
          autoComplete="name"
          required
          maxLength={100}
          className={fieldClass}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="email">Correo</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          className={fieldClass}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">Contraseña</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          className={fieldClass}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="passwordConfirmation">Repetí la contraseña</Label>
        <Input
          id="passwordConfirmation"
          name="passwordConfirmation"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          className={fieldClass}
        />
      </div>
      <LegalConsentCheckbox />
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <Button
        type="submit"
        disabled={pending}
        className="h-12 w-full rounded-full text-base"
      >
        {pending ? "Creando cuenta…" : "Crear cuenta"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        ¿Ya tenés cuenta?{" "}
        <Link
          href={
            callback
              ? `/login?${callbackParam}=${encodeURIComponent(callback)}`
              : "/login"
          }
          className="text-foreground underline underline-offset-4"
        >
          Ingresá
        </Link>
      </p>
    </form>
  );
}
