"use client";

import { Lock, MapPin, Pencil, Phone, User } from "lucide-react";
import Link from "next/link";
import { type ComponentType, type FormEvent, useEffect, useState } from "react";
import { AvatarEditor } from "@/components/avatar-editor";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { getProfile, type Profile, updateProfile } from "@/lib/profile";
import { useSessionStore } from "@/lib/session";

type EditableField = "name" | "phone" | "address";

const fields: {
  key: EditableField;
  label: string;
  icon: ComponentType<{ className?: string }>;
  placeholder: string;
  empty: string;
  type?: string;
  autoComplete: string;
}[] = [
  {
    key: "name",
    label: "Nombre",
    icon: User,
    placeholder: "Tu nombre",
    empty: "Sin nombre",
    autoComplete: "name",
  },
  {
    key: "phone",
    label: "Teléfono",
    icon: Phone,
    placeholder: "8888 8888",
    empty: "Agregá un teléfono para tus pedidos",
    type: "tel",
    autoComplete: "tel",
  },
  {
    key: "address",
    label: "Dirección",
    icon: MapPin,
    placeholder: "Barrio, calle y referencias",
    empty: "Agregá tu dirección de entrega",
    autoComplete: "street-address",
  },
];

function Row({
  field,
  profile,
  editing,
  disabled,
  onEdit,
  onCancel,
  onSave,
}: {
  field: (typeof fields)[number];
  profile: Profile;
  editing: boolean;
  disabled: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: (value: string) => Promise<void>;
}) {
  const value = profile[field.key] ?? "";
  const [draft, setDraft] = useState(value);
  const [pending, setPending] = useState(false);
  const Icon = field.icon;

  useEffect(() => {
    if (editing) {
      setDraft(value);
    }
  }, [editing, value]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    try {
      await onSave(draft);
    } finally {
      setPending(false);
    }
  }

  return (
    <li className="flex items-start gap-3 py-4">
      <span
        aria-hidden="true"
        className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-cream text-brand"
      >
        <Icon className="size-4" />
      </span>
      {editing ? (
        <form onSubmit={submit} className="flex min-w-0 flex-1 flex-col gap-2">
          <label
            htmlFor={`profile-${field.key}`}
            className="text-xs text-muted-foreground"
          >
            {field.label}
          </label>
          <Input
            id={`profile-${field.key}`}
            autoFocus
            type={field.type ?? "text"}
            autoComplete={field.autoComplete}
            value={draft}
            placeholder={field.placeholder}
            disabled={pending}
            required={field.key === "name"}
            onChange={(event) => setDraft(event.target.value)}
            className="h-10 rounded-xl"
          />
          <div className="flex gap-2">
            <Button
              type="submit"
              size="sm"
              disabled={pending}
              className="h-9 rounded-full px-4"
            >
              {pending ? "Guardando…" : "Guardar"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={pending}
              className="h-9 rounded-full px-4"
              onClick={onCancel}
            >
              Cancelar
            </Button>
          </div>
        </form>
      ) : (
        <>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">{field.label}</p>
            <p
              className={
                value
                  ? "break-words text-sm font-medium text-brand-ink"
                  : "text-sm text-muted-foreground"
              }
            >
              {value || field.empty}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            aria-label={`Editar ${field.label.toLowerCase()}`}
            className="h-8 shrink-0 rounded-full px-3"
            onClick={onEdit}
          >
            <Pencil aria-hidden data-icon="inline-start" />
            Editar
          </Button>
        </>
      )}
    </li>
  );
}

/** The signed-in user's account data: email (fixed), name, phone and address (editable). */
export function MyProfile({ roleLabel }: { roleLabel?: string }) {
  const status = useSessionStore((state) => state.status);
  const sessionUser = useSessionStore((state) => state.user);
  const loadSession = useSessionStore((state) => state.loadSession);
  const setUser = useSessionStore((state) => state.setUser);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [editing, setEditing] = useState<EditableField | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (useSessionStore.getState().status === "unknown") {
      void loadSession();
    }
  }, [loadSession]);

  useEffect(() => {
    if (status !== "authenticated") {
      return;
    }
    let active = true;
    getProfile()
      .then((result) => {
        if (active) {
          setProfile(result);
        }
      })
      .catch((caught) => {
        if (active) {
          setError(
            caught instanceof Error
              ? caught.message
              : "No se pudo cargar tu perfil.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [status]);

  async function save(field: EditableField, value: string) {
    if (!profile) {
      return;
    }
    setError(null);
    setNotice(null);
    const next = {
      name: profile.name,
      phone: profile.phone,
      address: profile.address,
      [field]: value.trim() === "" ? null : value.trim(),
    };
    try {
      const saved = await updateProfile({
        ...next,
        name: next.name ?? profile.name,
      });
      setProfile(saved);
      if (sessionUser && saved.name !== sessionUser.name) {
        setUser({ ...sessionUser, name: saved.name });
      }
      setEditing(null);
      setNotice("Guardamos tus cambios.");
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudieron guardar los cambios.",
      );
    }
  }

  async function saveImage(image: string | null) {
    if (!profile) {
      return;
    }
    const saved = await updateProfile({
      name: profile.name,
      phone: profile.phone,
      address: profile.address,
      image,
    });
    setProfile(saved);
    if (sessionUser) {
      setUser({ ...sessionUser, image: saved.image });
    }
    setError(null);
    setNotice("Actualizamos tu foto de perfil.");
  }

  if (status === "anonymous") {
    return (
      <section className="flex flex-col items-center gap-4 rounded-3xl border border-dashed border-brand-line px-6 py-16 text-center">
        <h1 className="font-serif text-3xl">Mi perfil</h1>
        <p className="text-sm text-muted-foreground">
          Ingresá para ver y editar tus datos.
        </p>
        <Link
          href="/login?callbackURL=/profile"
          className={buttonVariants({ className: "rounded-full" })}
        >
          Ingresar
        </Link>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="font-serif text-4xl">Mi perfil</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Tus datos de contacto. Los usamos para completar tus pedidos.
        </p>
      </div>

      {!profile && !error ? (
        <Skeleton className="h-72 w-full rounded-3xl" />
      ) : null}

      <div aria-live="polite">
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : notice ? (
          <p className="text-sm text-brand-ink">{notice}</p>
        ) : null}
      </div>

      {profile ? (
        <div className="overflow-hidden rounded-3xl border border-brand-line bg-white shadow-[0_1px_2px_rgb(38_58_53/0.05)]">
          <div className="flex items-center gap-4 border-b border-brand-line bg-brand-cream/50 p-5">
            <AvatarEditor
              name={profile.name}
              image={profile.image}
              onSave={saveImage}
            />
            <div className="min-w-0">
              <p className="truncate font-serif text-2xl text-brand-ink">
                {profile.name}
              </p>
              {roleLabel ? (
                <p className="text-xs text-muted-foreground">{roleLabel}</p>
              ) : null}
            </div>
          </div>
          <ul className="divide-y divide-brand-line px-5">
            <li className="flex items-start gap-3 py-4">
              <span
                aria-hidden="true"
                className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-cream text-brand"
              >
                <Lock className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">
                  Correo electrónico
                </p>
                <p className="break-all text-sm font-medium text-brand-ink">
                  {profile.email}
                </p>
                <p className="text-xs text-muted-foreground">
                  Es tu usuario para ingresar, por eso no se puede cambiar acá.
                </p>
              </div>
            </li>
            {fields.map((field) => (
              <Row
                key={field.key}
                field={field}
                profile={profile}
                editing={editing === field.key}
                disabled={editing !== null && editing !== field.key}
                onEdit={() => {
                  setNotice(null);
                  setError(null);
                  setEditing(field.key);
                }}
                onCancel={() => setEditing(null)}
                onSave={(value) => save(field.key, value)}
              />
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
