"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import { PasswordInput } from "@/components/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signIn } from "@/lib/api";
import { oauthQuery, signInForAssistant } from "@/lib/oauth";
import { callbackParam, homePathForRole, safeCallbackPath } from "@/lib/roles";
import { useSessionStore } from "@/lib/session";

export function LoginForm() {
  const router = useRouter();
  // Pages such as the cart send the visitor here and expect them back.
  const callback = safeCallbackPath(useSearchParams().get(callbackParam));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "");
    const password = String(form.get("password") ?? "");

    setPending(true);
    setError(null);

    try {
      // An assistant (Claude, ChatGPT) sent the visitor here to connect.
      const query = oauthQuery();
      if (query) {
        window.location.assign(
          await signInForAssistant(email, password, query),
        );
        return;
      }
      const user = await signIn(email, password);
      useSessionStore.getState().setUser(user);
      router.push(callback ?? homePathForRole(user.role));
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "No se pudo iniciar sesión.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="email">Correo</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          className="h-12 rounded-xl bg-brand-cream"
        />
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Contraseña</Label>
          <Link
            href="/forgot-password"
            className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            ¿Olvidaste tu contraseña?
          </Link>
        </div>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="current-password"
          required
          minLength={8}
          className="h-12 rounded-xl bg-brand-cream"
        />
      </div>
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
        {pending ? "Entrando…" : "Entrar"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        ¿No tenés cuenta?{" "}
        <Link
          href={
            callback
              ? `/register?${callbackParam}=${encodeURIComponent(callback)}`
              : "/register"
          }
          className="text-foreground underline underline-offset-4"
        >
          Creá una
        </Link>
      </p>
    </form>
  );
}
