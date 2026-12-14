"use client";

import { LocateFixed, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CategoryRecord } from "@/lib/catalog";
import type { DirectoryCity } from "@/lib/store-directory";

const selectClass =
  "h-11 w-full rounded-full border border-brand-line bg-white px-4 text-sm text-brand-ink outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

/** The URL of the directory for these filters, leaving out the empty ones. */
function directoryHref(form: HTMLFormElement): string {
  const params = new URLSearchParams();
  for (const [key, value] of new FormData(form)) {
    const text = String(value).trim();
    if (text) {
      params.set(key, text);
    }
  }
  const query = params.toString();
  return query ? `/stores?${query}` : "/stores";
}

/** A point rounded to about 100 m: enough to sort stores, and less precise in the URL. */
function rounded(value: number): string {
  return value.toFixed(3);
}

function locationError(error: GeolocationPositionError): string {
  if (error.code === error.PERMISSION_DENIED) {
    return "No nos diste permiso para usar tu ubicación. Activalo en la configuración del navegador o elegí tu ciudad.";
  }
  if (error.code === error.TIMEOUT) {
    return "Tu ubicación tardó demasiado. Intentá de nuevo.";
  }
  return "No pudimos obtener tu ubicación. Revisá que el GPS esté activado.";
}

/**
 * City, category and name filters, and "Cerca de mí". A plain GET form, so it works before
 * the page's JavaScript loads; once it has, a select applies at once.
 */
export function StoreDirectoryFilters({
  cities,
  categories,
  city,
  categoryId,
  q,
  near,
  locateOnLoad,
}: {
  cities: DirectoryCity[];
  categories: CategoryRecord[];
  city: string;
  categoryId: string;
  q: string;
  /** The buyer's point in the URL, when listing by distance. */
  near: { lat: number; lng: number } | null;
  /** Ask for the location as soon as the page opens (a "Cerca de mí" link). */
  locateOnLoad: boolean;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A city in the URL that no active store has any more stays selectable.
  const cityOptions =
    city &&
    !cities.some((item) => item.name.toLowerCase() === city.toLowerCase())
      ? [{ name: city, storeCount: 0 }, ...cities]
      : cities;

  function locate() {
    if (!("geolocation" in navigator)) {
      setError(
        "Tu navegador no puede compartir la ubicación. Elegí tu ciudad.",
      );
      return;
    }
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const params = new URLSearchParams();
        if (q) params.set("q", q);
        if (categoryId) params.set("category", categoryId);
        // Nearby already narrows the list; a city filter would hide neighbours.
        params.set("lat", rounded(position.coords.latitude));
        params.set("lng", rounded(position.coords.longitude));
        setLocating(false);
        router.push(`/stores?${params}`);
      },
      (failure) => {
        setLocating(false);
        setError(locationError(failure));
      },
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 300_000 },
    );
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: only once, on arrival
  useEffect(() => {
    if (locateOnLoad && !near) {
      locate();
    }
  }, []);

  function apply() {
    if (formRef.current) {
      router.push(directoryHref(formRef.current));
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    apply();
  }

  return (
    <form
      ref={formRef}
      action="/stores"
      method="get"
      aria-label="Filtrar tiendas"
      onSubmit={submit}
      className="grid gap-3 rounded-3xl border border-brand-line bg-white p-3 shadow-[0_12px_40px_rgba(38,58,53,0.06)] sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_13rem_13rem_auto]"
    >
      {near ? (
        <>
          <input type="hidden" name="lat" value={rounded(near.lat)} />
          <input type="hidden" name="lng" value={rounded(near.lng)} />
        </>
      ) : null}
      <div className="flex gap-2 sm:col-span-2 lg:col-span-1">
        <Input
          name="q"
          type="search"
          defaultValue={q}
          key={q}
          maxLength={100}
          aria-label="Nombre de la tienda"
          placeholder="Nombre de la tienda"
          className="h-11 flex-1 rounded-full border-brand-line bg-brand-cream px-4"
        />
        <Button
          type="submit"
          className="h-11 min-w-11 rounded-full px-3 sm:px-4"
        >
          <Search aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">Buscar</span>
        </Button>
      </div>
      <select
        name="city"
        aria-label="Ciudad"
        defaultValue={city}
        key={`city-${city}`}
        className={selectClass}
        onChange={apply}
      >
        <option value="">Todas las ciudades</option>
        {cityOptions.map((item) => (
          <option key={item.name} value={item.name}>
            {item.storeCount > 0
              ? `${item.name} (${item.storeCount})`
              : item.name}
          </option>
        ))}
      </select>
      <select
        name="category"
        aria-label="Categoría"
        defaultValue={categoryId}
        key={`category-${categoryId}`}
        className={selectClass}
        onChange={apply}
      >
        <option value="">Todas las categorías</option>
        {categories.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>
      <Button
        type="button"
        variant={near ? "default" : "outline"}
        disabled={locating}
        aria-pressed={Boolean(near)}
        className={
          near
            ? "h-11 rounded-full px-4 sm:col-span-2 lg:col-span-1"
            : "h-11 rounded-full border-brand/40 bg-brand-cream px-4 text-brand-ink sm:col-span-2 lg:col-span-1"
        }
        onClick={locate}
      >
        <LocateFixed aria-hidden="true" data-icon="inline-start" />
        {locating
          ? "Buscando tu ubicación…"
          : near
            ? "Actualizar ubicación"
            : "Cerca de mí"}
      </Button>
      {error ? (
        <p
          role="alert"
          className="text-sm text-destructive sm:col-span-2 lg:col-span-4"
        >
          {error}
        </p>
      ) : null}
    </form>
  );
}
