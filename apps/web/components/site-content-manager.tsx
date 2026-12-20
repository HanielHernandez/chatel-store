"use client";

import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  GripVertical,
  Monitor,
  Pencil,
  Plus,
  Smartphone,
  Trash2,
} from "lucide-react";
import { type FormEvent, useEffect, useId, useState } from "react";
import { PageHeader } from "@/components/dashboard/page-header";
import { BannerSlide } from "@/components/hero-carousel";
import { ImageDropzone } from "@/components/image-dropzone";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  type AdminBanner,
  type BannerInput,
  createBanner,
  deleteBanner,
  getAdminSiteContent,
  type NoticeInput,
  reorderBanners,
  saveNotice,
  updateBanner,
} from "@/lib/site-content";
import { cn } from "@/lib/utils";

/** An ISO time as a `datetime-local` value, in the browser's time zone. */
function toLocalInput(value: string | null): string {
  if (!value) {
    return "";
  }
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

/** A `datetime-local` value as an ISO time, or null when empty. */
function fromLocalInput(value: string): string | null {
  return value ? new Date(value).toISOString() : null;
}

function errorText(caught: unknown): string {
  return caught instanceof Error
    ? caught.message
    : "No se pudo completar la solicitud.";
}

type Status = { label: string; tone: "on" | "off" | "wait" };

function scheduleStatus(
  on: boolean,
  startsAt: string | null,
  endsAt: string | null,
  now = Date.now(),
): Status {
  if (!on) {
    return { label: "Oculto", tone: "off" };
  }
  if (startsAt && new Date(startsAt).getTime() > now) {
    return { label: "Programado", tone: "wait" };
  }
  if (endsAt && new Date(endsAt).getTime() <= now) {
    return { label: "Vencido", tone: "off" };
  }
  return { label: "Visible", tone: "on" };
}

function StatusBadge({ status }: { status: Status }) {
  return (
    <Badge
      variant={status.tone === "on" ? "default" : "secondary"}
      className={cn(
        status.tone === "wait" && "bg-brand-peach text-brand-ink",
        status.tone === "off" && "text-muted-foreground",
      )}
    >
      {status.label}
    </Badge>
  );
}

/** An on/off switch with its label. */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="inline-flex items-center gap-2 text-sm font-medium text-brand-ink disabled:opacity-60"
    >
      <span
        className={cn(
          "relative h-6 w-11 rounded-full transition-colors",
          checked ? "bg-brand" : "bg-brand-line",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform",
            checked && "translate-x-5",
          )}
        />
      </span>
      {label}
    </button>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: (id: string) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function DateFields({
  startsAt,
  endsAt,
  onChange,
}: {
  startsAt: string;
  endsAt: string;
  onChange: (value: { startsAt: string; endsAt: string }) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Desde (opcional)" hint="Vacío: desde ya.">
        {(id) => (
          <Input
            id={id}
            type="datetime-local"
            value={startsAt}
            onChange={(event) =>
              onChange({ startsAt: event.target.value, endsAt })
            }
          />
        )}
      </Field>
      <Field label="Hasta (opcional)" hint="Vacío: sin fecha de fin.">
        {(id) => (
          <Input
            id={id}
            type="datetime-local"
            value={endsAt}
            onChange={(event) =>
              onChange({ startsAt, endsAt: event.target.value })
            }
          />
        )}
      </Field>
    </div>
  );
}

const linkHint =
  "Una ruta del sitio (/products, #tiendas) o un enlace que empiece con https://.";

/* ------------------------------------------------------------------ */
/* Notice                                                              */
/* ------------------------------------------------------------------ */

type NoticeForm = {
  message: string;
  linkUrl: string;
  linkLabel: string;
  visible: boolean;
  startsAt: string;
  endsAt: string;
};

function NoticeEditor({ initial }: { initial: NoticeInput | null }) {
  const [form, setForm] = useState<NoticeForm>({
    message: initial?.message ?? "",
    linkUrl: initial?.linkUrl ?? "",
    linkLabel: initial?.linkLabel ?? "",
    visible: initial?.visible ?? false,
    startsAt: toLocalInput(initial?.startsAt ?? null),
    endsAt: toLocalInput(initial?.endsAt ?? null),
  });
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{
    text: string;
    error: boolean;
  } | null>(null);

  const status = scheduleStatus(
    form.visible,
    fromLocalInput(form.startsAt),
    fromLocalInput(form.endsAt),
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!form.message.trim()) {
      setMessage({ text: "Escribí el texto del aviso.", error: true });
      return;
    }
    setPending(true);
    setMessage(null);
    try {
      await saveNotice({
        message: form.message.trim(),
        linkUrl: form.linkUrl.trim() || null,
        linkLabel: form.linkLabel.trim() || null,
        visible: form.visible,
        startsAt: fromLocalInput(form.startsAt),
        endsAt: fromLocalInput(form.endsAt),
      });
      setMessage({
        text: "Aviso guardado. Se ve en el sitio en menos de un minuto.",
        error: false,
      });
    } catch (caught) {
      setMessage({ text: errorText(caught), error: true });
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      aria-labelledby="notice-heading"
      className="space-y-4 rounded-2xl border border-brand-line bg-white p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="notice-heading" className="font-serif text-2xl">
            Aviso del sitio
          </h2>
          <p className="text-sm text-muted-foreground">
            La franja de arriba de todas las páginas públicas.
          </p>
        </div>
        <StatusBadge status={status} />
      </div>

      <div className="overflow-hidden rounded-xl border border-brand-line">
        <p className="bg-muted px-3 py-1 text-xs text-muted-foreground">
          Vista previa
        </p>
        {form.message.trim() ? (
          <p className="bg-brand-ink px-4 py-2 text-center text-sm font-medium text-brand-peach">
            {form.message}
            {form.linkUrl.trim() ? (
              <span className="text-white underline underline-offset-2">
                {" "}
                {form.linkLabel.trim() || "Ver más"}
              </span>
            ) : null}
          </p>
        ) : (
          <p className="px-4 py-2 text-center text-sm text-muted-foreground">
            Sin texto
          </p>
        )}
      </div>

      <form className="space-y-4" onSubmit={submit}>
        <Switch
          checked={form.visible}
          onChange={(visible) => setForm({ ...form, visible })}
          label="Mostrar el aviso"
        />
        <Field label="Texto" hint={`${form.message.length}/200`}>
          {(id) => (
            <Textarea
              id={id}
              rows={2}
              maxLength={200}
              value={form.message}
              onChange={(event) =>
                setForm({ ...form, message: event.target.value })
              }
            />
          )}
        </Field>
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <Field label="Enlace (opcional)" hint={linkHint}>
            {(id) => (
              <Input
                id={id}
                value={form.linkUrl}
                placeholder="/register"
                onChange={(event) =>
                  setForm({ ...form, linkUrl: event.target.value })
                }
              />
            )}
          </Field>
          <Field label="Texto del enlace" hint="Por defecto: Ver más.">
            {(id) => (
              <Input
                id={id}
                maxLength={40}
                value={form.linkLabel}
                placeholder="Ver más"
                onChange={(event) =>
                  setForm({ ...form, linkLabel: event.target.value })
                }
              />
            )}
          </Field>
        </div>
        <DateFields
          startsAt={form.startsAt}
          endsAt={form.endsAt}
          onChange={(dates) => setForm({ ...form, ...dates })}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" className="rounded-full" disabled={pending}>
            {pending ? "Guardando…" : "Guardar aviso"}
          </Button>
          {message ? (
            <p
              role={message.error ? "alert" : "status"}
              className={cn(
                "text-sm",
                message.error ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {message.text}
            </p>
          ) : null}
        </div>
      </form>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Banners                                                             */
/* ------------------------------------------------------------------ */

type BannerForm = {
  kicker: string;
  title: string;
  text: string;
  linkUrl: string;
  linkLabel: string;
  imageUrl: string | null;
  mobileImageUrl: string | null;
  active: boolean;
  startsAt: string;
  endsAt: string;
};

function formFor(banner: AdminBanner | null): BannerForm {
  return {
    kicker: banner?.kicker ?? "",
    title: banner?.title ?? "",
    text: banner?.text ?? "",
    linkUrl: banner?.linkUrl ?? "",
    linkLabel: banner?.linkLabel ?? "",
    imageUrl: banner?.imageUrl ?? null,
    mobileImageUrl: banner?.mobileImageUrl ?? null,
    active: banner?.active ?? true,
    startsAt: toLocalInput(banner?.startsAt ?? null),
    endsAt: toLocalInput(banner?.endsAt ?? null),
  };
}

function inputFor(form: BannerForm): BannerInput {
  return {
    kicker: form.kicker.trim() || null,
    title: form.title.trim() || null,
    text: form.text.trim() || null,
    linkUrl: form.linkUrl.trim() || null,
    linkLabel: form.linkLabel.trim() || null,
    imageUrl: form.imageUrl,
    mobileImageUrl: form.imageUrl ? form.mobileImageUrl : null,
    active: form.active,
    startsAt: fromLocalInput(form.startsAt),
    endsAt: fromLocalInput(form.endsAt),
  };
}

function inputOf(banner: AdminBanner): BannerInput {
  const { id: _id, sortOrder: _sortOrder, ...rest } = banner;
  return rest;
}

function BannerEditor({
  banner,
  open,
  onClose,
  onSaved,
}: {
  banner: AdminBanner | null;
  open: boolean;
  onClose: () => void;
  onSaved: (banner: AdminBanner) => void;
}) {
  const [form, setForm] = useState<BannerForm>(() => formFor(banner));
  const [preview, setPreview] = useState<"desktop" | "mobile">("desktop");
  const [uploading, setUploading] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!form.imageUrl && !form.title.trim()) {
      setError("Un banner necesita una imagen o un título.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const input = inputFor(form);
      const saved = banner
        ? await updateBanner(banner.id, input)
        : await createBanner(input);
      onSaved(saved);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(false);
    }
  }

  const previewBanner = {
    id: banner?.id ?? "new",
    ...inputFor(form),
  };
  const canPreview = Boolean(form.imageUrl || form.title.trim());

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) {
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[92vh] w-[min(100%-2rem,60rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{banner ? "Editar banner" : "Nuevo banner"}</DialogTitle>
          <DialogDescription>
            Con imagen, la imagen es el banner y los textos van encima. Sin
            imagen, el banner usa los colores de Chatel y necesita un título.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">Vista previa</p>
            <div className="flex gap-1">
              <Button
                type="button"
                size="sm"
                variant={preview === "desktop" ? "default" : "outline"}
                className="rounded-full"
                onClick={() => setPreview("desktop")}
              >
                <Monitor aria-hidden="true" /> Computadora
              </Button>
              <Button
                type="button"
                size="sm"
                variant={preview === "mobile" ? "default" : "outline"}
                className="rounded-full"
                onClick={() => setPreview("mobile")}
              >
                <Smartphone aria-hidden="true" /> Teléfono
              </Button>
            </div>
          </div>
          <div className="rounded-2xl bg-muted p-3">
            {canPreview ? (
              <div
                className={cn(
                  "pointer-events-none",
                  preview === "mobile" && "mx-auto w-[22rem] max-w-full",
                )}
              >
                <BannerSlide
                  banner={previewBanner}
                  forceMobile={preview === "mobile"}
                />
              </div>
            ) : (
              <p className="py-10 text-center text-sm text-muted-foreground">
                Subí una imagen o escribí un título para ver el banner.
              </p>
            )}
          </div>
        </div>

        <form className="mt-5 space-y-4" onSubmit={submit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <ImageDropzone
              label="Imagen (computadora)"
              kind="banner"
              value={form.imageUrl}
              onChange={(imageUrl) =>
                setForm((current) => ({ ...current, imageUrl }))
              }
              onPendingChange={setUploading}
            />
            <ImageDropzone
              label="Imagen para teléfono (opcional)"
              kind="banner"
              value={form.mobileImageUrl}
              disabled={!form.imageUrl}
              onChange={(mobileImageUrl) =>
                setForm((current) => ({ ...current, mobileImageUrl }))
              }
              onPendingChange={setUploading}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Computadora: 1600 × 600 px. Teléfono: 1080 × 1080 px, cuadrada. Sin
            imagen de teléfono, se recorta la de computadora al centro.
          </p>

          <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
            <Field label="Etiqueta (opcional)" hint="Ej.: Moda">
              {(id) => (
                <Input
                  id={id}
                  maxLength={40}
                  value={form.kicker}
                  onChange={(event) =>
                    setForm({ ...form, kicker: event.target.value })
                  }
                />
              )}
            </Field>
            <Field label={form.imageUrl ? "Título (opcional)" : "Título"}>
              {(id) => (
                <Input
                  id={id}
                  maxLength={80}
                  value={form.title}
                  onChange={(event) =>
                    setForm({ ...form, title: event.target.value })
                  }
                />
              )}
            </Field>
          </div>
          <Field label="Texto (opcional)">
            {(id) => (
              <Textarea
                id={id}
                rows={2}
                maxLength={200}
                value={form.text}
                onChange={(event) =>
                  setForm({ ...form, text: event.target.value })
                }
              />
            )}
          </Field>
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
            <Field label="Enlace (opcional)" hint={linkHint}>
              {(id) => (
                <Input
                  id={id}
                  value={form.linkUrl}
                  placeholder="/stores/mi-tienda"
                  onChange={(event) =>
                    setForm({ ...form, linkUrl: event.target.value })
                  }
                />
              )}
            </Field>
            <Field label="Texto del botón" hint="Por defecto: Ver más.">
              {(id) => (
                <Input
                  id={id}
                  maxLength={30}
                  value={form.linkLabel}
                  placeholder="Ver más"
                  onChange={(event) =>
                    setForm({ ...form, linkLabel: event.target.value })
                  }
                />
              )}
            </Field>
          </div>
          <DateFields
            startsAt={form.startsAt}
            endsAt={form.endsAt}
            onChange={(dates) => setForm({ ...form, ...dates })}
          />
          <Switch
            checked={form.active}
            onChange={(active) => setForm({ ...form, active })}
            label="Mostrar en el inicio"
          />
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              disabled={pending}
              onClick={onClose}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              className="rounded-full"
              disabled={pending || uploading}
            >
              {pending ? "Guardando…" : "Guardar banner"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function BannerThumb({ banner }: { banner: AdminBanner }) {
  if (banner.imageUrl) {
    return (
      // biome-ignore lint/performance/noImgElement: banners are served from public storage
      <img
        src={banner.imageUrl}
        alt=""
        className="h-16 w-40 shrink-0 rounded-lg object-cover"
      />
    );
  }
  return (
    <div className="flex h-16 w-40 shrink-0 items-center overflow-hidden rounded-lg bg-brand-ink px-3">
      <span className="line-clamp-2 font-serif text-sm leading-tight text-white">
        {banner.title}
      </span>
    </div>
  );
}

function BannerList({ initial }: { initial: AdminBanner[] }) {
  const [banners, setBanners] = useState(initial);
  const [editing, setEditing] = useState<AdminBanner | "new" | null>(null);
  const [deleting, setDeleting] = useState<AdminBanner | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function saveOrder(next: AdminBanner[]) {
    const previous = banners;
    setBanners(next);
    setError(null);
    try {
      setBanners(await reorderBanners(next.map((banner) => banner.id)));
    } catch (caught) {
      setBanners(previous);
      setError(errorText(caught));
    }
  }

  function move(from: number, to: number): AdminBanner[] {
    const next = [...banners];
    const [item] = next.splice(from, 1);
    if (item) {
      next.splice(to, 0, item);
    }
    return next;
  }

  async function toggle(banner: AdminBanner) {
    setError(null);
    try {
      const saved = await updateBanner(banner.id, {
        ...inputOf(banner),
        active: !banner.active,
      });
      setBanners((current) =>
        current.map((item) => (item.id === saved.id ? saved : item)),
      );
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  async function confirmDelete() {
    if (!deleting) {
      return;
    }
    setBusy(true);
    try {
      await deleteBanner(deleting.id);
      setBanners((current) =>
        current.filter((item) => item.id !== deleting.id),
      );
      setDeleting(null);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  const visibleCount = banners.filter(
    (banner) =>
      scheduleStatus(banner.active, banner.startsAt, banner.endsAt).tone ===
      "on",
  ).length;

  return (
    <section
      aria-labelledby="banners-heading"
      className="space-y-4 rounded-2xl border border-brand-line bg-white p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="banners-heading" className="font-serif text-2xl">
            Carrusel del inicio
          </h2>
          <p className="text-sm text-muted-foreground">
            {visibleCount === 0
              ? "Ningún banner visible: el inicio no muestra el carrusel."
              : visibleCount === 1
                ? "1 banner visible: se muestra solo, sin flechas."
                : `${visibleCount} banners visibles. Arrastralos para cambiar el orden.`}
          </p>
        </div>
        <Button
          type="button"
          className="rounded-full"
          onClick={() => setEditing("new")}
        >
          <Plus aria-hidden="true" /> Agregar banner
        </Button>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {banners.length === 0 ? (
        <p className="rounded-xl border border-dashed border-brand-line px-4 py-8 text-center text-sm text-muted-foreground">
          Todavía no hay banners.
        </p>
      ) : (
        <ol className="space-y-2">
          {banners.map((banner, index) => (
            <li
              key={banner.id}
              draggable
              onDragStart={() => setDragId(banner.id)}
              onDragOver={(event) => {
                event.preventDefault();
                if (!dragId || dragId === banner.id) {
                  return;
                }
                const from = banners.findIndex((item) => item.id === dragId);
                setBanners(move(from, index));
              }}
              onDragEnd={() => {
                if (dragId) {
                  setDragId(null);
                  void saveOrder(banners);
                }
              }}
              className={cn(
                "flex flex-wrap items-center gap-3 rounded-xl border border-brand-line bg-white p-2 pr-3 sm:flex-nowrap",
                dragId === banner.id && "opacity-50",
              )}
            >
              <GripVertical
                aria-hidden="true"
                className="hidden size-4 shrink-0 cursor-grab text-muted-foreground sm:block"
              />
              <BannerThumb banner={banner} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {banner.title || "Banner con imagen"}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {[
                    banner.kicker,
                    banner.linkUrl ? `Enlace: ${banner.linkUrl}` : null,
                    banner.mobileImageUrl ? "Imagen de teléfono" : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "Sin enlace"}
                </p>
              </div>
              <StatusBadge
                status={scheduleStatus(
                  banner.active,
                  banner.startsAt,
                  banner.endsAt,
                )}
              />
              <div className="flex items-center gap-1">
                <Switch
                  checked={banner.active}
                  onChange={() => void toggle(banner)}
                  label=""
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Subir"
                  disabled={index === 0}
                  onClick={() => void saveOrder(move(index, index - 1))}
                >
                  <ArrowUp aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Bajar"
                  disabled={index === banners.length - 1}
                  onClick={() => void saveOrder(move(index, index + 1))}
                >
                  <ArrowDown aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Editar"
                  onClick={() => setEditing(banner)}
                >
                  <Pencil aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Eliminar"
                  onClick={() => setDeleting(banner)}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </div>
            </li>
          ))}
        </ol>
      )}

      {editing ? (
        <BannerEditor
          key={editing === "new" ? "new" : editing.id}
          banner={editing === "new" ? null : editing}
          open
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setBanners((current) =>
              current.some((item) => item.id === saved.id)
                ? current.map((item) => (item.id === saved.id ? saved : item))
                : [...current, saved],
            );
            setEditing(null);
          }}
        />
      ) : null}

      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open && !busy) {
            setDeleting(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Eliminar este banner?</DialogTitle>
            <DialogDescription>
              Si solo querés quitarlo por un tiempo, apagalo en vez de
              eliminarlo.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              disabled={busy}
              onClick={() => setDeleting(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="rounded-full"
              disabled={busy}
              onClick={() => void confirmDelete()}
            >
              {busy ? "Eliminando…" : "Eliminar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

/** The admin screen for the site notice and the home carousel. */
export function SiteContentManager() {
  const [content, setContent] = useState<Awaited<
    ReturnType<typeof getAdminSiteContent>
  > | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getAdminSiteContent()
      .then(setContent)
      .catch((caught) => setError(errorText(caught)));
  }, []);

  return (
    <section className="space-y-6">
      <PageHeader
        title="Contenido del sitio"
        description="El aviso de arriba y los banners del inicio. Los cambios se ven en el sitio en menos de un minuto."
        actions={
          <a
            href="/"
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-brand underline-offset-2 hover:underline"
          >
            Ver el sitio <ExternalLink aria-hidden="true" className="size-4" />
          </a>
        }
      />
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : content ? (
        <>
          <NoticeEditor initial={content.notice} />
          <BannerList initial={content.banners} />
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      )}
    </section>
  );
}
