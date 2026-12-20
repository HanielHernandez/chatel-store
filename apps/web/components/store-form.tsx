"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { CityPicker } from "@/components/city-picker";
import { ImageDropzone } from "@/components/image-dropzone";
import { OpeningHoursEditor } from "@/components/opening-hours-editor";
import { StoreLocationPicker } from "@/components/store-location-picker";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
  createCategory,
  createStore,
  listCategories,
  type OpeningHours,
  type StoreStatus,
} from "@/lib/catalog";
import type { Coordinates } from "@/lib/coordinates";
import { scheduleError, toApiHours } from "@/lib/opening-hours";

const statuses: { value: StoreStatus; label: string }[] = [
  { value: "DRAFT", label: "Borrador" },
  { value: "ACTIVE", label: "Activa" },
];
const newCategory = "new";
const fieldClass = "h-12 rounded-xl bg-brand-cream";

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

export function StoreForm() {
  const router = useRouter();
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [city, setCity] = useState("");
  const [status, setStatus] = useState<StoreStatus>("DRAFT");
  const [hours, setHours] = useState<OpeningHours>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [coverImageUrl, setCoverImageUrl] = useState<string | null>(null);
  const [logoPending, setLogoPending] = useState(false);
  const [coverPending, setCoverPending] = useState(false);
  const [location, setLocation] = useState<Coordinates | null>(null);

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
          setFormError(
            caught instanceof Error
              ? caught.message
              : "No se pudieron cargar las categorías.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setFormError(null);

    let selectedCategory = categoryId;
    let sortOrder: number | undefined;
    const hoursProblem = scheduleError(hours);
    if (hoursProblem) {
      setFormError(hoursProblem);
      return;
    }
    const openingHours = toApiHours(hours);

    try {
      const rawOrder = String(data.get("sortOrder") ?? "").trim();
      if (rawOrder) {
        sortOrder = Number(rawOrder);
        if (!Number.isInteger(sortOrder) || sortOrder < 0) {
          throw new Error("El orden debe ser un número entero desde 0.");
        }
      }
    } catch (caught) {
      setFormError(
        caught instanceof Error ? caught.message : "Revisá los datos.",
      );
      return;
    }

    if (!selectedCategory) {
      setFormError("Elegí una categoría.");
      return;
    }

    setPending(true);

    try {
      if (selectedCategory === newCategory) {
        const name = String(data.get("newCategory") ?? "").trim();
        if (!name) {
          setFormError("Escribí el nombre de la categoría.");
          return;
        }
        const created = await createCategory(name);
        selectedCategory = created.id;
        setCategoryId(created.id);
      }

      const description = String(data.get("description") ?? "").trim();
      const address = String(data.get("address") ?? "").trim();
      const city = String(data.get("city") ?? "").trim();
      const phone = String(data.get("phone") ?? "").trim();
      const whatsapp = String(data.get("whatsapp") ?? "").trim();
      const slug = String(data.get("slug") ?? "").trim();

      await createStore({
        name: String(data.get("name") ?? "").trim(),
        email: String(data.get("email") ?? "").trim(),
        categoryId: selectedCategory,
        status,
        ...(description ? { description } : {}),
        ...(address ? { address } : {}),
        ...(city ? { city } : {}),
        ...(phone ? { phone } : {}),
        ...(whatsapp ? { whatsapp } : {}),
        ...(slug ? { slug } : {}),
        ...(location
          ? { latitude: location.latitude, longitude: location.longitude }
          : {}),
        ...(logoUrl ? { logoUrl } : {}),
        ...(coverImageUrl ? { coverImageUrl } : {}),
        ...(openingHours ? { openingHours } : {}),
        ...(sortOrder === undefined ? {} : { sortOrder }),
      });

      router.push("/dashboard/stores");
      router.refresh();
    } catch (caught) {
      setFormError(
        caught instanceof Error
          ? caught.message
          : "No se pudo crear la tienda.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="font-serif text-4xl">Nueva tienda</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Los datos quedan guardados para revisión del catálogo.
        </p>
      </div>
      <Card className="border-brand-line">
        <CardHeader>
          <CardTitle>Datos de la tienda</CardTitle>
          <CardDescription>
            <Link
              href="/dashboard/stores"
              className="text-brand hover:underline"
            >
              Volver al listado
            </Link>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="grid gap-4 md:grid-cols-2">
            <ImageDropzone
              label="Logo"
              kind="logo"
              value={logoUrl}
              onChange={setLogoUrl}
              onPendingChange={setLogoPending}
              disabled={pending}
            />
            <ImageDropzone
              label="Banner"
              kind="cover"
              value={coverImageUrl}
              onChange={setCoverImageUrl}
              onPendingChange={setCoverPending}
              disabled={pending}
            />
            <Field id="store-name" label="Nombre">
              <Input
                id="store-name"
                name="name"
                required
                maxLength={150}
                className={fieldClass}
              />
            </Field>
            <Field id="store-slug" label="Slug">
              <Input
                id="store-slug"
                name="slug"
                maxLength={180}
                placeholder="se-genera-del-nombre"
                className={fieldClass}
              />
            </Field>
            <Field id="store-status" label="Estado">
              <Select
                value={status}
                onValueChange={(value) => {
                  if (value) {
                    setStatus(value as StoreStatus);
                  }
                }}
              >
                <SelectTrigger id="store-status" className={fieldClass}>
                  <SelectValue>
                    {(value: StoreStatus) =>
                      statuses.find((item) => item.value === value)?.label
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {statuses.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field id="store-category" label="Categoría">
              <Select
                value={categoryId || null}
                onValueChange={(value) => setCategoryId(value ?? "")}
              >
                <SelectTrigger id="store-category" className={fieldClass}>
                  <SelectValue placeholder="Elegí una categoría">
                    {(value: string | null) =>
                      value === newCategory
                        ? "Nueva categoría"
                        : (categories.find((category) => category.id === value)
                            ?.name ?? "Elegí una categoría")
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {categories.map((category) => (
                    <SelectItem key={category.id} value={category.id}>
                      {category.name}
                    </SelectItem>
                  ))}
                  <SelectItem value={newCategory}>Nueva categoría</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            {categoryId === newCategory ? (
              <Field id="store-new-category" label="Nombre de la categoría">
                <Input
                  id="store-new-category"
                  name="newCategory"
                  required
                  maxLength={80}
                  className={fieldClass}
                />
              </Field>
            ) : null}
            <Field id="store-phone" label="Teléfono">
              <Input
                id="store-phone"
                name="phone"
                maxLength={30}
                autoComplete="tel"
                className={fieldClass}
              />
            </Field>
            <Field id="store-whatsapp" label="WhatsApp">
              <Input
                id="store-whatsapp"
                name="whatsapp"
                maxLength={30}
                className={fieldClass}
              />
            </Field>
            <Field id="store-email" label="Correo">
              <Input
                id="store-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                className={fieldClass}
              />
            </Field>
            <Field id="store-city" label="Ciudad">
              <CityPicker
                id="store-city"
                name="city"
                value={city}
                onChange={setCity}
              />
            </Field>
            <div className="md:col-span-2">
              <Field id="store-address" label="Dirección">
                <Input
                  id="store-address"
                  name="address"
                  maxLength={500}
                  className={fieldClass}
                />
              </Field>
            </div>
            <div className="md:col-span-2">
              <StoreLocationPicker value={location} onChange={setLocation} />
            </div>
            <Field id="store-order" label="Orden">
              <Input
                id="store-order"
                name="sortOrder"
                type="number"
                min={0}
                step={1}
                className={fieldClass}
              />
            </Field>
            <div className="md:col-span-2">
              <OpeningHoursEditor
                id="store-hours"
                value={hours}
                disabled={pending}
                onChange={setHours}
              />
            </div>
            <div className="md:col-span-2">
              <Field id="store-description" label="Descripción">
                <Textarea
                  id="store-description"
                  name="description"
                  maxLength={5000}
                  className="min-h-24 rounded-xl bg-brand-cream"
                />
              </Field>
            </div>
            {formError ? (
              <p
                role="alert"
                className="text-sm text-destructive md:col-span-2"
              >
                {formError}
              </p>
            ) : null}
            <div>
              <Button
                type="submit"
                disabled={pending || logoPending || coverPending}
                className="h-12 rounded-full px-6"
              >
                {pending ? "Guardando…" : "Crear tienda"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </section>
  );
}
