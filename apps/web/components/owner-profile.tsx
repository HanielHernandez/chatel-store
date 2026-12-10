"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { isAdminRole, isBusinessOwnerRole } from "@/lib/roles";
import { useSessionStore } from "@/lib/session";

function roleLabel(role: string): string {
  if (isAdminRole(role)) {
    return role.includes("SUPER_ADMIN")
      ? "Super administrador"
      : "Administrador";
  }
  if (isBusinessOwnerRole(role)) {
    return "Dueño";
  }
  return "Cliente";
}

export function OwnerProfile() {
  const user = useSessionStore((state) => state.user);

  return (
    <section className="space-y-6">
      <div>
        <h1 className="font-serif text-4xl">Mi perfil</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Los datos de tu cuenta.
        </p>
      </div>
      {user ? (
        <Card className="max-w-xl border-brand-line">
          <CardHeader>
            <CardTitle>{user.name}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4">
              <div>
                <dt className="text-xs text-muted-foreground">Correo</dt>
                <dd className="text-sm text-brand-ink">{user.email}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Rol</dt>
                <dd className="text-sm text-brand-ink">
                  {roleLabel(user.role)}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      ) : (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      )}
    </section>
  );
}
