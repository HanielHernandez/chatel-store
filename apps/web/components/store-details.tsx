"use client";

import { ImagePlus, Save, X } from "lucide-react";
import { type ReactNode, useEffect, useId, useState } from "react";
import { CityPicker } from "@/components/city-picker";
import { OpeningHoursEditor } from "@/components/opening-hours-editor";
import { StoreLocationPicker } from "@/components/store-location-picker";
import { StorePaymentSettings } from "@/components/store-payment-settings";
import { StoreProfile } from "@/components/store-profile";
import { StoreStatusNotice } from "@/components/store-status-notice";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  type CategoryRecord,
  listCategories,
  listMyStores,
  type OpeningHours,
  type StoreRecord,
  updateStore,
} from "@/lib/catalog";
import type { Coordinates } from "@/lib/coordinates";
import { scheduleError, toApiHours } from "@/lib/opening-hours";
import { createOwnerStore } from "@/lib/owner-invites";
import { isBusinessOwnerRole } from "@/lib/roles";
import { useSessionStore } from "@/lib/session";
import { type StoreImageKind, uploadStoreImage } from "@/lib/uploads";
import { cn } from "@/lib/utils";

const fieldClass = "h-12 rounded-xl bg-brand-cream";
const maxImageBytes = 5 * 1024 * 1024;
const acceptedImages = "image/jpeg,image/png,image/webp";

function blankToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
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
  submitLabel = "Guardar",
  className,
}: {
  pending: boolean;
  onCancel?: () => void;
  submitLabel?: string;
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
        {pending ? "Guardando…" : submitLabel}
      </Button>
      {onCancel ? (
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
      ) : null}
    </div>
  );
}

function StoreImageDialog({
  open,
  kind,
  storeId,
  storeName,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  kind: StoreImageKind;
  /** The store the image counts against. */
  storeId: string;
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
      const uploaded = await uploadStoreImage(kind, file, storeId);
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

/** What the store form edits; the same fields create and update a store. */
export type StoreInfoValues = {
  name: string;
  categoryId: string;
  description: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string;
  latitude: number | null;
  longitude: number | null;
  openingHours: OpeningHours | null;
};

function StoreInfoForm({
  idPrefix,
  title,
  initial,
  categoryName,
  requireDescription = false,
  submitLabel,
  onSave,
  onCancel,
}: {
  idPrefix: string;
  title: string;
  initial: StoreInfoValues;
  /** Shown in the category picker until the list loads. */
  categoryName?: string;
  requireDescription?: boolean;
  submitLabel?: string;
  onSave: (values: StoreInfoValues) => Promise<void>;
  /** Without it the form has no Cancelar button. */
  onCancel?: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description ?? "");
  const [address, setAddress] = useState(initial.address ?? "");
  const [city, setCity] = useState(initial.city ?? "");
  const [phone, setPhone] = useState(initial.phone ?? "");
  const [whatsapp, setWhatsapp] = useState(initial.whatsapp ?? "");
  const [email, setEmail] = useState(initial.email);
  const [location, setLocation] = useState<Coordinates | null>(
    initial.latitude != null && initial.longitude != null
      ? { latitude: initial.latitude, longitude: initial.longitude }
      : null,
  );
  const [hours, setHours] = useState<OpeningHours>(
    () => initial.openingHours ?? [],
  );
  const [categoryId, setCategoryId] = useState(initial.categoryId);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);

  useEffect(() => {
    let active = true;

    listCategories()
      .then((items) => {
        if (active) {
          setCategories(items);
        }
      })
      .catch((caught) => {
        if (active) {
          setError(
            messageFrom(caught, "No se pudieron cargar las categorías."),
          );
        }
      });

    return () => {
      active = false;
    };
  }, []);

  async function save() {
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (!trimmedName || !trimmedEmail) {
      setError("El nombre y el correo son obligatorios.");
      return;
    }

    if (requireDescription && !description.trim()) {
      setError("Completá la descripción.");
      return;
    }

    if (!categoryId) {
      setError("Elegí una categoría.");
      return;
    }

    const hoursProblem = scheduleError(hours);
    if (hoursProblem) {
      setError(hoursProblem);
      return;
    }

    setPending(true);
    setError(null);
    try {
      await onSave({
        name: trimmedName,
        categoryId,
        description: blankToNull(description),
        address: blankToNull(address),
        city: blankToNull(city),
        phone: blankToNull(phone),
        whatsapp: blankToNull(whatsapp),
        email: trimmedEmail,
        latitude: location?.latitude ?? null,
        longitude: location?.longitude ?? null,
        openingHours: toApiHours(hours),
      });
    } catch (caught) {
      setError(messageFrom(caught, "No se pudo guardar la tienda."));
    } finally {
      setPending(false);
    }
  }

  const actions = (className?: string) => (
    <FormActions
      pending={pending}
      onCancel={onCancel}
      submitLabel={submitLabel}
      className={className}
    />
  );

  return (
    <form
      className="grid gap-4 rounded-3xl border border-brand-line bg-white px-5 py-6 shadow-[0_12px_40px_rgba(38,58,53,0.08)] sm:px-7 md:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="flex flex-col gap-3 border-b border-brand-line pb-4 sm:flex-row sm:items-center sm:justify-between md:col-span-2">
        <h2 className="font-serif text-2xl text-brand-ink">{title}</h2>
        {actions()}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive md:col-span-2">
          {error}
        </p>
      ) : null}
      <Field id={`${idPrefix}-name`} label="Nombre">
        <Input
          id={`${idPrefix}-name`}
          value={name}
          required
          maxLength={150}
          disabled={pending}
          className={fieldClass}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Field id={`${idPrefix}-category`} label="Categoría">
        <Select
          value={categoryId || null}
          disabled={pending}
          onValueChange={(value) => setCategoryId(value ?? "")}
        >
          <SelectTrigger id={`${idPrefix}-category`} className={fieldClass}>
            <SelectValue placeholder="Elegí una categoría">
              {categories.find((item) => item.id === categoryId)?.name ??
                (categoryId ? categoryName : undefined)}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {categories.map((category) => (
              <SelectItem key={category.id} value={category.id}>
                {category.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field id={`${idPrefix}-phone`} label="Teléfono">
        <Input
          id={`${idPrefix}-phone`}
          value={phone}
          maxLength={30}
          autoComplete="tel"
          disabled={pending}
          className={fieldClass}
          onChange={(event) => setPhone(event.target.value)}
        />
      </Field>
      <Field id={`${idPrefix}-whatsapp`} label="WhatsApp">
        <Input
          id={`${idPrefix}-whatsapp`}
          value={whatsapp}
          maxLength={30}
          disabled={pending}
          className={fieldClass}
          onChange={(event) => setWhatsapp(event.target.value)}
        />
      </Field>
      <Field id={`${idPrefix}-email`} label="Correo">
        <Input
          id={`${idPrefix}-email`}
          type="email"
          value={email}
          required
          autoComplete="email"
          disabled={pending}
          className={fieldClass}
          onChange={(event) => setEmail(event.target.value)}
        />
      </Field>
      <Field id={`${idPrefix}-city`} label="Ciudad">
        <CityPicker
          id={`${idPrefix}-city`}
          value={city}
          disabled={pending}
          onChange={setCity}
        />
      </Field>
      <div className="md:col-span-2">
        <Field id={`${idPrefix}-address`} label="Dirección">
          <Input
            id={`${idPrefix}-address`}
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
      <div className="md:col-span-2">
        <OpeningHoursEditor
          id={`${idPrefix}-hours`}
          value={hours}
          disabled={pending}
          onChange={setHours}
        />
      </div>
      <div className="md:col-span-2">
        <Field id={`${idPrefix}-description`} label="Descripción">
          <Textarea
            id={`${idPrefix}-description`}
            value={description}
            required={requireDescription}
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
      {actions("md:col-span-2")}
    </form>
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
  const [imageKind, setImageKind] = useState<StoreImageKind | null>(null);

  async function saveInfo(values: StoreInfoValues) {
    const saved = await updateStore(store.id, values);
    onUpdated(saved);
    setEditing(false);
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
        onEditInfo={() => setEditing(true)}
      >
        {editing ? (
          <StoreInfoForm
            idPrefix={store.id}
            title="Editar datos de la tienda"
            initial={{
              name: store.name,
              categoryId: store.categoryId,
              description: store.description,
              address: store.address,
              city: store.city,
              phone: store.phone,
              whatsapp: store.whatsapp,
              email: store.email,
              latitude: store.latitude,
              longitude: store.longitude,
              openingHours: store.openingHours,
            }}
            categoryName={store.category.name}
            onSave={saveInfo}
            onCancel={() => setEditing(false)}
          />
        ) : null}
      </StoreProfile>
      <StoreImageDialog
        open={imageKind !== null}
        kind={imageKind ?? "logo"}
        storeId={store.id}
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

/**
 * For an owner who skipped creating the store during onboarding: the same
 * form as editing, saved through the onboarding endpoint.
 */
function CreateStoreCard({
  email,
  onCreated,
}: {
  email: string;
  onCreated: (store: StoreRecord) => void;
}) {
  async function create(values: StoreInfoValues) {
    const saved = await createOwnerStore({
      name: values.name,
      categoryId: values.categoryId,
      description: values.description ?? "",
      ...(values.address ? { address: values.address } : {}),
      ...(values.city ? { city: values.city } : {}),
      ...(values.phone ? { phone: values.phone } : {}),
      ...(values.whatsapp ? { whatsapp: values.whatsapp } : {}),
      email: values.email,
      ...(values.latitude != null && values.longitude != null
        ? { latitude: values.latitude, longitude: values.longitude }
        : {}),
      ...(values.openingHours ? { openingHours: values.openingHours } : {}),
    });
    onCreated(saved);
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-brand-line bg-brand-cream px-5 py-4 text-sm text-brand-ink">
        Todavía no tenés una tienda. Completá estos datos y tocá Guardar para
        crearla como borrador. Después podés subir el logo y el banner, y
        publicarla cuando tenga productos.
      </div>
      <StoreInfoForm
        idPrefix="new-store"
        title="Crear tu tienda"
        initial={{
          name: "",
          categoryId: "",
          description: null,
          address: null,
          city: null,
          phone: null,
          whatsapp: null,
          email,
          latitude: null,
          longitude: null,
          openingHours: null,
        }}
        requireDescription
        onSave={create}
      />
    </div>
  );
}

export function StoreDetails() {
  const user = useSessionStore((state) => state.user);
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

  const canCreate = user ? isBusinessOwnerRole(user.role) : false;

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
      {stores?.length === 0 && user && canCreate ? (
        <CreateStoreCard
          email={user.email}
          onCreated={(store) => setStores([store])}
        />
      ) : null}
      {stores?.length === 0 && user && !canCreate ? (
        <p className="text-sm text-muted-foreground">
          Todavía no tenés una tienda.
        </p>
      ) : null}
      {stores?.map((store) => (
        <div key={store.id} className="space-y-4">
          <div data-tour="store-status">
            <StoreStatusNotice store={store} onPublished={updateListedStore} />
          </div>
          <StoreCard store={store} onUpdated={updateListedStore} />
          <StorePaymentSettings store={store} onUpdated={updateListedStore} />
        </div>
      ))}
    </section>
  );
}
