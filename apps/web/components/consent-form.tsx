"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { answerConsent, getOAuthClientName } from "@/lib/oauth";

const scopeLabels: Record<string, string> = {
  openid: "Saber qué cuenta de Chatel sos",
  offline_access: "Seguir conectado hasta que lo desconectes",
  "tiendas:leer": "Ver tus tiendas y su estado",
};

/** The host that receives the access, which the app can't make up. */
function hostOf(url: string | null): string | null {
  try {
    return url ? new URL(url).host : null;
  } catch {
    return null;
  }
}

export function ConsentForm() {
  const params = useSearchParams();
  const clientId = params.get("client_id");
  const host = hostOf(params.get("redirect_uri"));
  const scopes = (params.get("scope") ?? "").split(" ").filter(Boolean);
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (clientId) {
      getOAuthClientName(clientId).then(setName);
    }
  }, [clientId]);

  async function answer(accept: boolean) {
    setPending(true);
    setError(null);
    try {
      window.location.assign(await answerConsent(accept));
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "No se pudo continuar.",
      );
      setPending(false);
    }
  }

  if (!clientId || !host) {
    return (
      <p role="alert" className="text-center text-sm">
        Este enlace no es válido. Volvé a conectar desde tu asistente.
      </p>
    );
  }

  return (
    <div className="space-y-5">
      <p>
        <strong>{name ?? "Una aplicación"}</strong> quiere entrar a tu cuenta.
        El acceso se envía a <strong>{host}</strong>.
      </p>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {scopes.map((scope) => (
          <li key={scope}>{scopeLabels[scope] ?? scope}</li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex gap-3">
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => answer(false)}
          className="h-12 flex-1 rounded-full"
        >
          Cancelar
        </Button>
        <Button
          disabled={pending}
          onClick={() => answer(true)}
          className="h-12 flex-1 rounded-full"
        >
          Permitir
        </Button>
      </div>
    </div>
  );
}
