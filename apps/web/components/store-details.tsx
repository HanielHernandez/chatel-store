"use client";

import { ImagePlus, Save, X } from "lucide-react";
import { type ReactNode, useEffect, useId, useState } from "react";
import { StoreLocationPicker } from "@/components/store-location-picker";
import { StoreProfile } from "@/components/store-profile";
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
  listMyStores,
  type OpeningHours,
  type StoreRecord,
  updateStore,
} from "@/lib/catalog";
import type { Coordinates } from "@/lib/coordinates";
import { type StoreImageKind, uploadStoreImage } from "@/lib/uploads";
import { cn } from "@/lib/utils";

const dayLabels = [
  ["monday", "Lunes"],
  ["tuesday", "Martes"],
  ["wednesday", "Miércoles"],
  ["thursday", "Jueves"],
  ["friday", "Viernes"],
  ["saturday", "Sábado"],
  ["sunday", "Domingo"],
] as const;

const fieldClass = "h-12 rounded-xl bg-brand-cream";
const maxImageBytes = 5 * 1024 * 1024;
const acceptedImages = "image/jpeg,image/png,image/webp";

type DayKey = (typeof dayLabels)[number][0];
type HoursDraft = Record<DayKey, { open: string; close: string }>;

function blankToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function hoursDraft(hours: OpeningHours | null): HoursDraft {
  return Object.fromEntries(
    dayLabels.map(([day]) => [
      day,
      {
        open: hours?.[day]?.open ?? "",
        close: hours?.[day]?.close ?? "",
      },
    ]),
  ) as HoursDraft;
}

function openingHoursFromDraft(draft: HoursDraft): OpeningHours | null {
  const hours: OpeningHours = {};
  let any = false;

  for (const [day, label] of dayLabels) {
    const open = draft[day].open.trim();
    const close = draft[day].close.trim();
    if (!open && !close) {
      continue;
    }
    if (!open || !close) {
      throw new Error(`Completá la apertura y el cierre de ${label}.`);
    }
    hours[day] = { open, close };
    any = true;
  }

  return any ? hours : null;
}

function messageFrom(caught: unknown, fallback: string) {
  return caught instanceof Error ? caught.message : fallback;
}

function Field({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

function FormActions({
  pending,
  onCancel,
  className,
}: {
  pending: boolean;
  onCancel: () => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      <Button
        type="submit"
        disabled={pending}
        className="h-12 rounded-full px-6"
      >
        <Save aria-hidden="true" />
        {pending ? "Guardando…" : "Guardar"}
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        className="h-12 rounded-full px-6"
        onClick={onCancel}
      >
        <X aria-hidden="true" />
        Cancelar
      </Button>
    </div>
  );
}

function StoreImageDialog({
  open,
  kind,
  storeName,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  kind: StoreImageKind;
  storeName: string;
  onOpenChange: (open: boolean) => void;
  onSave: (url: string) => Promise<void>;
}) {
  const inputId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const title = kind === "logo" ? "Logo" : "Banner";

  useEffect(() => {
    return () => {
      if (preview) {
        URL.revokeObjectURL(preview);
      }
    };
  }, [preview]);

  function reset() {
    setFile(null);
    setPreview((current) => {
      if (current) {
        URL.revokeObjectURL(current);
      }
      return null;
    });
    setError(null);
    setDragging(false);
  }

  function close(nextOpen: boolean) {
    if (!nextOpen && !pending) {
      reset();
      onOpenChange(false);
    }
  }

  function choose(next: File | undefined) {
    if (!next || pending) {
      return;
    }

    const allowed =
      next.type === "image/jpeg" ||
      next.type === "image/png" ||
      next.type === "image/webp" ||
      /\.(jpe?g|png|webp)$/i.test(next.name);

    if (!allowed) {
      setError("La imagen debe ser JPG, PNG o WebP.");
      return;
    }
    if (next.size <= 0 || next.size > maxImageBytes) {
      setError("La imagen puede pesar hasta 5 MB.");
      return;
    }

    setError(null);
    setFile(next);
    setPreview((current) => {
      if (current) {
        URL.revokeObjectURL(current);
      }
      return URL.createObjectURL(next);
    });
  }

  async function accept() {
    if (!file || pending) {
      return;
    }

    setPending(true);
    setError(null);
    try {
      const uploaded = await uploadStoreImage(kind, file);
      await onSave(uploaded.url);
      reset();
      onOpenChange(false);
    } catch (caught) {
      setError(messageFrom(caught, "No se pudo guardar la imagen."));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Elegí una imagen para {storeName}. La vista previa aparece acá antes
            de guardarla.
          </DialogDescription>
        </DialogHeader>
        <label
          htmlFor={inputId}
          onDragOver={(event) => {
            event.preventDefault();
            if (!pending) {
              setDragging(true);
            }
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            choose(event.dataTransfer.files[0]);
          }}
          className={cn(
            "mt-4 flex min-h-40 cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-brand-line bg-brand-cream px-4 py-4 text-center text-sm text-brand-ink",
            dragging && "border-brand bg-white",
            pending && "pointer-events-none opacity-60",
          )}
        >
          <input
            id={inputId}
            type="file"
            accept={acceptedImages}
            className="sr-only"
            disabled={pending}
            onChange={(event) => {
              choose(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          {preview ? (
            // biome-ignore lint/performance/noImgElement: the preview is a local object URL
            <img
              src={preview}
              alt={`Vista previa del ${title.toLowerCase()}`}
              className={
                kind === "logo"
                  ? "size-24 rounded-full object-cover"
                  : "h-32 w-full rounded-lg object-cover"
              }
            />
          ) : (
            <ImagePlus className="size-5 text-brand" />
          )}
          <span>
            {preview
              ? "Arrastrá otra imagen o hacé clic para cambiarla"
              : "Arrastrá una imagen o hacé clic para elegirla"}
          </span>
          <span className="text-xs text-muted-foreground">
            JPG, PNG o WebP. Hasta 5 MB.
          </span>
        </label>
        {error ? (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => close(false)}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={!file || pending}
            onClick={() => void accept()}
          >
            {pending ? "Guardando…" : "Aceptar"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function StoreCard({
  store,
  onUpdated,
}: {
  store: StoreRecord;
  onUpdated: (store: StoreRecord) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imageKind, setImageKind] = useState<StoreImageKind | null>(null);
  const [name, setName] = useState(store.name);
  const [description, setDescription] = useState(store.description ?? "");
  const [address, setAddress] = useState(store.address ?? "");
  const [phone, setPhone] = useState(store.phone ?? "");
  const [whatsapp, setWhatsapp] = useState(store.whatsapp ?? "");
  const [email, setEmail] = useState(store.email);
  const [location, setLocation] = useState<Coordinates | null>(
    store.latitude != null && store.longitude != null
      ? { latitude: store.latitude, longitude: store.longitude }
      : null,
  );
  const [hours, setHours] = useState<HoursDraft>(() =>
    hoursDraft(store.openingHours),
  );

  function startEditing() {
    setName(store.name);
    setDescription(store.description ?? "");
    setAddress(store.address ?? "");
    setPhone(store.phone ?? "");
    setWhatsapp(store.whatsapp ?? "");
    setEmail(store.email);
    setLocation(
      store.latitude != null && store.longitude != null
        ? { latitude: store.latitude, longitude: store.longitude }
        : null,
    );
    setHours(hoursDraft(store.openingHours));
    setError(null);
    setEditing(true);
  }

  function cancelEditing() {
    setEditing(false);
    setError(null);
  }

  async function saveInfo() {
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (!trimmedName || !trimmedEmail) {
      setError("El nombre y el correo son obligatorios.");
      return;
    }

    let openingHours: OpeningHours | null;
    try {
      openingHours = openingHoursFromDraft(hours);
    } catch (caught) {
      setError(messageFrom(caught, "Revisá el horario."));
      return;
    }

    setPending(true);
    setError(null);
    try {
      const saved = await updateStore(store.id, {
        name: trimmedName,
        description: blankToNull(description),
        address: blankToNull(address),
        phone: blankToNull(phone),
        whatsapp: blankToNull(whatsapp),
        email: trimmedEmail,
        latitude: location?.latitude ?? null,
        longitude: location?.longitude ?? null,
        openingHours,
      });
      onUpdated(saved);
      setEditing(false);
    } catch (caught) {
      setError(messageFrom(caught, "No se pudo guardar la tienda."));
    } finally {
      setPending(false);
    }
  }

  async function saveImage(url: string) {
    if (!imageKind) {
      return;
    }
    const saved = await updateStore(
      store.id,
      imageKind === "logo" ? { logoUrl: url } : { coverImageUrl: url },
    );
    onUpdated(saved);
  }

  return (
    <>
      <StoreProfile
        store={store}
        editable
        editing={editing}
        onEditBanner={() => setImageKind("cover")}
        onEditLogo={() => setImageKind("logo")}
        onEditInfo={startEditing}
      >
        {editing ? (
          <form
            className="grid gap-4 rounded-3xl border border-brand-line bg-white px-5 py-6 shadow-[0_12px_40px_rgba(38,58,53,0.08)] sm:px-7 md:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              void saveInfo();
            }}
          >
            <div className="flex flex-col gap-3 border-b border-brand-line pb-4 sm:flex-row sm:items-center sm:justify-between md:col-span-2">
              <h2 className="font-serif text-2xl text-brand-ink">
                Editar datos de la tienda
              </h2>
              <FormActions pending={pending} onCancel={cancelEditing} />
            </div>
            {error ? (
              <p
                role="alert"
                className="text-sm text-destructive md:col-span-2"
              >
                {error}
              </p>
            ) : null}
            <Field id={`${store.id}-name`} label="Nombre">
              <Input
                id={`${store.id}-name`}
                value={name}
                required
                maxLength={150}
                disabled={pending}
                className={fieldClass}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            <Field id={`${store.id}-phone`} label="Teléfono">
              <Input
                id={`${store.id}-phone`}
                value={phone}
                maxLength={30}
                autoComplete="tel"
                disabled={pending}
                className={fieldClass}
                onChange={(event) => setPhone(event.target.value)}
              />
            </Field>
            <Field id={`${store.id}-whatsapp`} label="WhatsApp">
              <Input
                id={`${store.id}-whatsapp`}
                value={whatsapp}
                maxLength={30}
                disabled={pending}
                className={fieldClass}
                onChange={(event) => setWhatsapp(event.target.value)}
              />
            </Field>
            <Field id={`${store.id}-email`} label="Correo">
              <Input
                id={`${store.id}-email`}
                type="email"
                value={email}
                required
                autoComplete="email"
                disabled={pending}
                className={fieldClass}
                onChange={(event) => setEmail(event.target.value)}
              />
            </Field>
            <div className="md:col-span-2">
              <Field id={`${store.id}-address`} label="Dirección">
                <Input
                  id={`${store.id}-address`}
                  value={address}
                  maxLength={500}
                  disabled={pending}
                  className={fieldClass}
                  onChange={(event) => setAddress(event.target.value)}
                />
              </Field>
            </div>
            <div className="md:col-span-2">
              <StoreLocationPicker
                value={location}
                disabled={pending}
                onChange={setLocation}
              />
            </div>
            <fieldset className="space-y-3 md:col-span-2">
              <legend className="text-sm font-medium text-brand-ink">
                Horario
              </legend>
              <div className="grid gap-3">
                {dayLabels.map(([day, label]) => (
                  <div
                    key={day}
                    className="grid grid-cols-[7rem_1fr_1fr] items-center gap-3"
                  >
                    <span className="text-sm text-brand-ink">{label}</span>
                    <Input
                      type="time"
                      aria-label={`${label} abre`}
                      value={hours[day].open}
                      disabled={pending}
                      className={fieldClass}
                      onChange={(event) =>
                        setHours((current) => ({
                          ...current,
                          [day]: { ...current[day], open: event.target.value },
                        }))
                      }
                    />
                    <Input
                      type="time"
                      aria-label={`${label} cierra`}
                      value={hours[day].close}
                      disabled={pending}
                      className={fieldClass}
                      onChange={(event) =>
                        setHours((current) => ({
                          ...current,
                          [day]: { ...current[day], close: event.target.value },
                        }))
                      }
                    />
                  </div>
                ))}
              </div>
            </fieldset>
            <div className="md:col-span-2">
              <Field id={`${store.id}-description`} label="Descripción">
                <Textarea
                  id={`${store.id}-description`}
                  value={description}
                  maxLength={5000}
                  disabled={pending}
                  className="min-h-24 rounded-xl bg-brand-cream"
                  onChange={(event) => setDescription(event.target.value)}
                />
              </Field>
            </div>
            {error ? (
              <p className="text-sm text-destructive md:col-span-2">{error}</p>
            ) : null}
            <FormActions
              pending={pending}
              onCancel={cancelEditing}
              className="md:col-span-2"
            />
          </form>
        ) : null}
      </StoreProfile>
      <StoreImageDialog
        open={imageKind !== null}
        kind={imageKind ?? "logo"}
        storeName={store.name}
        onOpenChange={(open) => {
          if (!open) {
            setImageKind(null);
          }
        }}
        onSave={saveImage}
      />
    </>
  );
}

export function StoreDetails() {
  const [stores, setStores] = useState<StoreRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    listMyStores()
      .then((items) => {
        if (active) {
          setStores(items);
          setError(null);
        }
      })
      .catch((caught) => {
        if (active) {
          setError(messageFrom(caught, "No se pudo cargar tu tienda."));
        }
      });

    return () => {
      active = false;
    };
  }, []);

  function updateListedStore(next: StoreRecord) {
    setStores(
      (current) =>
        current?.map((item) => (item.id === next.id ? next : item)) ?? current,
    );
  }

  return (
    <section className="space-y-10">
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {stores === null && !error ? (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      ) : null}
      {stores?.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Todavía no tenés una tienda.
        </p>
      ) : null}
      {stores?.map((store) => (
        <StoreCard key={store.id} store={store} onUpdated={updateListedStore} />
      ))}
    </section>
  );
}
