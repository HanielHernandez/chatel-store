"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { CityPicker } from "@/components/city-picker";
import { ImageDropzone } from "@/components/image-dropzone";
import { LegalConsentCheckbox } from "@/components/legal-page";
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
import { signIn } from "@/lib/api";
import { type CategoryRecord, listCategories } from "@/lib/catalog";
import type { Coordinates } from "@/lib/coordinates";
import {
  acceptOwnerInvite,
  createOwnerStore,
  previewOwnerInvite,
} from "@/lib/owner-invites";
import { useSessionStore } from "@/lib/session";

const steps = ["Cuenta", "Tienda", "Imágenes", "Ubicación"] as const;
const fieldClass = "h-12 rounded-xl bg-brand-cream";

export function OwnerOnboarding() {
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const setUser = useSessionStore((state) => state.setUser);
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [coverImageUrl, setCoverImageUrl] = useState<string | null>(null);
  const [logoPending, setLogoPending] = useState(false);
  const [coverPending, setCoverPending] = useState(false);
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [location, setLocation] = useState<Coordinates | null>(null);
  const [phone, setPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [created, setCreated] = useState(false);

  useEffect(() => {
    if (!created) {
      return;
    }

    const timeout = window.setTimeout(() => {
      router.push("/dashboard?created=1");
    }, 1600);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [created, router]);

  useEffect(() => {
    let active = true;

    if (!token) {
      setInviteError("El enlace de invitación no es válido.");
      setLoading(false);
      return;
    }

    previewOwnerInvite(token)
      .then((invite) => {
        if (active) {
          setEmail(invite.email);
          setInviteError(null);
        }
      })
      .catch((caught) => {
        if (active) {
          setInviteError(
            caught instanceof Error
              ? caught.message
              : "El enlace de invitación no es válido.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    listCategories()
      .then((items) => {
        if (active) {
          setCategories(items);
        }
      })
      .catch(() => {
        if (active) {
          setCategories([]);
        }
      });

    return () => {
      active = false;
    };
  }, [token]);

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (password.length < 8) {
      setFormError("La contraseña debe tener al menos 8 caracteres.");
      return;
    }
    if (password !== passwordConfirmation) {
      setFormError("Las contraseñas no coinciden.");
      return;
    }
    if (!acceptTerms) {
      setFormError(
        "Para crear tu cuenta, aceptá los Términos y condiciones y la Política de privacidad.",
      );
      return;
    }

    setPending(true);
    try {
      await acceptOwnerInvite({
        token,
        password,
        passwordConfirmation,
        acceptTerms,
      });
      const user = await signIn(email, password);
      setUser(user);
      setStep(1);
    } catch (caught) {
      setFormError(
        caught instanceof Error
          ? caught.message
          : "No se pudo crear la cuenta.",
      );
    } finally {
      setPending(false);
    }
  }

  function continueStore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim() || !description.trim() || !categoryId) {
      setFormError("Completá el nombre, la descripción y la categoría.");
      return;
    }
    setFormError(null);
    setStep(2);
  }

  async function finish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    try {
      if (contactEmail.trim()) {
        const valid = new URL(`mailto:${contactEmail.trim()}`);
        if (!valid.pathname.includes("@")) {
          throw new Error("El correo de contacto no es válido.");
        }
      }
    } catch (caught) {
      setFormError(
        caught instanceof Error ? caught.message : "Revisá los datos.",
      );
      return;
    }

    setPending(true);
    try {
      await createOwnerStore({
        name: name.trim(),
        description: description.trim(),
        categoryId,
        ...(logoUrl ? { logoUrl } : {}),
        ...(coverImageUrl ? { coverImageUrl } : {}),
        ...(address.trim() ? { address: address.trim() } : {}),
        ...(city.trim() ? { city: city.trim() } : {}),
        ...(location
          ? {
              latitude: location.latitude,
              longitude: location.longitude,
            }
          : {}),
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        ...(contactEmail.trim() ? { email: contactEmail.trim() } : {}),
      });
      setCreated(true);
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
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-10">
      <p className="font-serif text-2xl text-brand">chatel.</p>
      <h1 className="mt-6 font-serif text-4xl text-brand-ink">
        Crear tu tienda
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Primero creás la cuenta de dueño y después cargás los datos de la
        tienda.
      </p>

      {loading ? <p className="mt-8 text-sm">Cargando invitación…</p> : null}
      {inviteError ? (
        <p role="alert" className="mt-8 text-sm text-destructive">
          {inviteError}
        </p>
      ) : null}

      {!loading && !inviteError && created ? (
        <Card className="mt-8 border-brand-line">
          <CardHeader>
            <CardTitle>Tienda creada</CardTitle>
            <CardDescription>
              {name} quedó guardada como borrador. Te llevamos al panel.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : null}

      {!loading && !inviteError && !created ? (
        <Card className="mt-8 border-brand-line">
          <CardHeader>
            <CardTitle>
              Paso {step + 1} de {steps.length}: {steps[step]}
            </CardTitle>
            <CardDescription>{email}</CardDescription>
          </CardHeader>
          <CardContent>
            {step === 0 ? (
              <form onSubmit={createAccount} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="owner-email">Correo</Label>
                  <Input
                    id="owner-email"
                    type="email"
                    value={email}
                    readOnly
                    className={fieldClass}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="owner-password">Contraseña</Label>
                  <Input
                    id="owner-password"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className={fieldClass}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="owner-password-repeat">
                    Repetir contraseña
                  </Label>
                  <Input
                    id="owner-password-repeat"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={passwordConfirmation}
                    onChange={(event) =>
                      setPasswordConfirmation(event.target.value)
                    }
                    className={fieldClass}
                  />
                </div>
                <LegalConsentCheckbox
                  id="owner-accept-terms"
                  checked={acceptTerms}
                  onCheckedChange={setAcceptTerms}
                />
                {formError ? (
                  <p role="alert" className="text-sm text-destructive">
                    {formError}
                  </p>
                ) : null}
                <Button
                  type="submit"
                  disabled={pending}
                  className="h-12 rounded-full px-6"
                >
                  {pending ? "Creando cuenta…" : "Crear cuenta"}
                </Button>
              </form>
            ) : null}

            {step === 1 ? (
              <form onSubmit={continueStore} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="store-name">Nombre</Label>
                  <Input
                    id="store-name"
                    required
                    maxLength={150}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    className={fieldClass}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="store-description">Descripción</Label>
                  <Textarea
                    id="store-description"
                    required
                    maxLength={5000}
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    className="min-h-24 rounded-xl bg-brand-cream"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="store-category">Categoría</Label>
                  <Select
                    value={categoryId || null}
                    onValueChange={(value) => setCategoryId(value ?? "")}
                  >
                    <SelectTrigger id="store-category" className={fieldClass}>
                      <SelectValue placeholder="Elegí una categoría">
                        {(value: string | null) =>
                          categories.find((category) => category.id === value)
                            ?.name ?? "Elegí una categoría"
                        }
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
                </div>
                {categories.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Todavía no hay categorías. Un administrador tiene que crear
                    una antes de continuar.
                  </p>
                ) : null}
                {formError ? (
                  <p role="alert" className="text-sm text-destructive">
                    {formError}
                  </p>
                ) : null}
                <Button type="submit" className="h-12 rounded-full px-6">
                  Continuar
                </Button>
              </form>
            ) : null}

            {step === 2 ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  setFormError(null);
                  setStep(3);
                }}
                className="space-y-4"
              >
                <div className="grid gap-4 md:grid-cols-2">
                  <ImageDropzone
                    label="Logo"
                    kind="logo"
                    value={logoUrl}
                    onChange={setLogoUrl}
                    onPendingChange={setLogoPending}
                  />
                  <ImageDropzone
                    label="Banner"
                    kind="cover"
                    value={coverImageUrl}
                    onChange={setCoverImageUrl}
                    onPendingChange={setCoverPending}
                  />
                </div>
                <div className="flex gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setStep(1)}
                  >
                    Atrás
                  </Button>
                  <Button
                    type="submit"
                    disabled={logoPending || coverPending}
                    className="h-12 rounded-full px-6"
                  >
                    Continuar
                  </Button>
                </div>
              </form>
            ) : null}

            {step === 3 ? (
              <form onSubmit={finish} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="store-city">Ciudad</Label>
                  <CityPicker id="store-city" value={city} onChange={setCity} />
                  <p className="text-xs text-muted-foreground">
                    Los compradores buscan tiendas por ciudad.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="store-address">Dirección</Label>
                  <Input
                    id="store-address"
                    maxLength={500}
                    value={address}
                    onChange={(event) => setAddress(event.target.value)}
                    className={fieldClass}
                  />
                </div>
                <StoreLocationPicker value={location} onChange={setLocation} />
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="store-phone">Teléfono</Label>
                    <Input
                      id="store-phone"
                      maxLength={30}
                      autoComplete="tel"
                      placeholder="Opcional"
                      value={phone}
                      onChange={(event) => setPhone(event.target.value)}
                      className={fieldClass}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="store-contact-email">
                      Correo de contacto
                    </Label>
                    <Input
                      id="store-contact-email"
                      type="email"
                      placeholder="Opcional"
                      value={contactEmail}
                      onChange={(event) => setContactEmail(event.target.value)}
                      className={fieldClass}
                    />
                  </div>
                </div>
                {formError ? (
                  <p role="alert" className="text-sm text-destructive">
                    {formError}
                  </p>
                ) : null}
                <div className="flex gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setStep(2)}
                  >
                    Atrás
                  </Button>
                  <Button
                    type="submit"
                    disabled={pending}
                    className="h-12 rounded-full px-6"
                  >
                    {pending ? "Guardando…" : "Crear tienda"}
                  </Button>
                </div>
              </form>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </main>
  );
}
