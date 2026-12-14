import { ChevronLeft, ChevronRight, MapPin, Store, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { StarRating } from "@/components/star-rating";
import { StoreDirectoryFilters } from "@/components/store-directory-filters";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { type CategoryRecord, listCategories } from "@/lib/catalog";
import {
  type DirectoryStore,
  directoryPageSize,
  getStoreDirectory,
} from "@/lib/store-directory";
import { cn } from "@/lib/utils";

// Filters come from the URL, so every request renders its own list.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

/** A coordinate from the URL, or null when missing or out of range. */
function readCoordinate(value: string, limit: number): number | null {
  if (!value) return null;
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
}

type Filters = {
  city: string;
  categoryId: string;
  q: string;
  page: number;
  near: { lat: number; lng: number } | null;
};

function readFilters(
  params: Record<string, string | string[] | undefined>,
): Filters {
  const page = Number(first(params.page));
  const category = first(params.category);
  const lat = readCoordinate(first(params.lat), 90);
  const lng = readCoordinate(first(params.lng), 180);
  return {
    near: lat !== null && lng !== null ? { lat, lng } : null,
    city: first(params.city).slice(0, 80),
    categoryId: uuidPattern.test(category) ? category.toLowerCase() : "",
    q: first(params.q).slice(0, 100),
    page: Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1,
  };
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: SearchParams;
}): Promise<Metadata> {
  const { city, near } = readFilters(await searchParams);
  if (near) {
    // A buyer's own location: never worth indexing.
    return {
      title: "Tiendas cerca de vos · Chatel",
      robots: { index: false },
    };
  }
  const title = city ? `Tiendas en ${city} · Chatel` : "Tiendas · Chatel";
  return {
    title,
    description: city
      ? `Encontrá tiendas locales en ${city} y hacé tu pedido en Chatel.`
      : "Encontrá tiendas locales de Nicaragua por ciudad y categoría.",
  };
}

/** The directory URL with these filters and page; empty ones are left out. */
function hrefFor(filters: Filters): string {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.city) params.set("city", filters.city);
  if (filters.categoryId) params.set("category", filters.categoryId);
  if (filters.near) {
    params.set("lat", filters.near.lat.toFixed(3));
    params.set("lng", filters.near.lng.toFixed(3));
  }
  if (filters.page > 1) params.set("page", String(filters.page));
  const query = params.toString();
  return query ? `/stores?${query}` : "/stores";
}

/** Page numbers with gaps, so a long list stays a short row of links. */
function pageWindow(current: number, pages: number): (number | "gap")[] {
  if (pages <= 5) {
    return Array.from({ length: pages }, (_, index) => index + 1);
  }
  const sorted = [...new Set([1, pages, current - 1, current, current + 1])]
    .filter((page) => page >= 1 && page <= pages)
    .sort((a, b) => a - b);
  const window: (number | "gap")[] = [];
  for (const page of sorted) {
    const previous = window.at(-1);
    if (typeof previous === "number" && page - previous > 1) {
      window.push("gap");
    }
    window.push(page);
  }
  return window;
}

/** "a 350 m" or "a 2,4 km". */
function formatDistance(km: number): string {
  if (km < 1) {
    return `a ${Math.max(100, Math.round(km * 10) * 100)} m`;
  }
  return `a ${km.toLocaleString("es-NI", { maximumFractionDigits: km < 10 ? 1 : 0 })} km`;
}

function DirectoryCard({ store }: { store: DirectoryStore }) {
  return (
    <li>
      <Link
        href={`/stores/${encodeURIComponent(store.slug)}`}
        className="group flex h-full items-start gap-3 rounded-2xl border border-brand-line bg-white p-3 shadow-[0_8px_24px_rgba(38,58,53,0.05)] transition duration-200 hover:border-brand/40 hover:shadow-[0_16px_36px_rgba(38,58,53,0.12)] focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none motion-reduce:transition-none sm:p-4"
      >
        <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-brand-line bg-brand-cream text-brand">
          {store.logoUrl ? (
            // biome-ignore lint/performance/noImgElement: logos come from the storage host
            <img
              src={store.logoUrl}
              alt=""
              loading="lazy"
              width={64}
              height={64}
              className="size-full object-cover"
            />
          ) : (
            <Store aria-hidden="true" className="size-7" />
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="line-clamp-2 font-semibold leading-snug text-brand-ink group-hover:text-brand">
            {store.name}
          </span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
            <span>{store.category.name}</span>
            {store.city || store.distanceKm != null ? (
              <span className="inline-flex items-center gap-1">
                <MapPin aria-hidden="true" className="size-3.5 text-brand" />
                {[
                  store.city,
                  store.distanceKm != null
                    ? formatDistance(store.distanceKm)
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            ) : null}
          </span>
          {store.description ? (
            <span className="line-clamp-2 text-sm text-muted-foreground">
              {store.description}
            </span>
          ) : null}
          <StarRating
            value={store.avgRating}
            count={store.reviewCount}
            className="pt-0.5"
          />
        </span>
      </Link>
    </li>
  );
}

function Pagination({ filters, pages }: { filters: Filters; pages: number }) {
  const { page } = filters;
  const linkClass = "h-11 rounded-full bg-white px-4";
  return (
    <nav
      aria-label="Páginas"
      className="flex flex-wrap items-center justify-center gap-2 pt-2"
    >
      {page > 1 ? (
        <Link
          href={hrefFor({ ...filters, page: page - 1 })}
          rel="prev"
          className={buttonVariants({
            variant: "outline",
            className: linkClass,
          })}
        >
          <ChevronLeft aria-hidden data-icon="inline-start" />
          Anterior
        </Link>
      ) : null}
      {pageWindow(page, pages).map((item, index) =>
        item === "gap" ? (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: gaps have no identity
            key={`gap-${index}`}
            className="px-1 text-muted-foreground"
            aria-hidden="true"
          >
            …
          </span>
        ) : (
          <Link
            key={item}
            href={hrefFor({ ...filters, page: item })}
            aria-current={item === page ? "page" : undefined}
            aria-label={`Página ${item}`}
            className={buttonVariants({
              variant: item === page ? "default" : "outline",
              className: cn(
                "h-11 min-w-11 rounded-full px-0",
                item === page ? undefined : "bg-white",
              ),
            })}
          >
            {item}
          </Link>
        ),
      )}
      {page < pages ? (
        <Link
          href={hrefFor({ ...filters, page: page + 1 })}
          rel="next"
          className={buttonVariants({
            variant: "outline",
            className: linkClass,
          })}
        >
          Siguiente
          <ChevronRight aria-hidden data-icon="inline-end" />
        </Link>
      ) : null}
    </nav>
  );
}

export default async function StoresDirectoryPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const filters = readFilters(params);
  const locateOnLoad = first(params.near) === "1";
  const [directory, categories] = await Promise.all([
    getStoreDirectory({
      page: filters.page,
      city: filters.city || undefined,
      categoryId: filters.categoryId || undefined,
      q: filters.q || undefined,
      ...(filters.near ? filters.near : {}),
    }).catch(() => null),
    listCategories().catch((): CategoryRecord[] => []),
  ]);
  const filtered = Boolean(
    filters.city || filters.categoryId || filters.q || filters.near,
  );
  const pages = directory
    ? Math.max(1, Math.ceil(directory.total / directoryPageSize))
    : 1;

  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-5 px-4 py-8">
        <div className="flex flex-col gap-1">
          <h1 className="font-serif text-3xl text-brand-ink sm:text-4xl">
            {filters.near
              ? "Tiendas cerca de vos"
              : filters.city
                ? `Tiendas en ${filters.city}`
                : "Tiendas"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {filters.near
              ? "Las más cercanas primero, según la ubicación que marcaron en el mapa."
              : "Encontrá negocios locales cerca de vos y hacé tu pedido."}
          </p>
        </div>

        <StoreDirectoryFilters
          cities={directory?.cities ?? []}
          categories={categories}
          city={filters.city}
          categoryId={filters.categoryId}
          q={filters.q}
          near={filters.near}
          locateOnLoad={locateOnLoad}
        />

        {!directory ? (
          <p role="alert" className="text-sm text-destructive">
            No se pudieron cargar las tiendas. Intentá de nuevo en un momento.
          </p>
        ) : directory.items.length === 0 ? (
          <Empty className="rounded-3xl border border-dashed border-brand-line bg-white px-6 py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Store aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>
                {filters.near
                  ? "No encontramos tiendas cerca"
                  : filtered
                    ? "No hay tiendas con esos filtros"
                    : "Todavía no hay tiendas"}
              </EmptyTitle>
              <EmptyDescription>
                {filters.near
                  ? "Ninguna tienda con esos filtros marcó su ubicación en el mapa todavía. Probá buscando por ciudad."
                  : filtered
                    ? "Probá con otra ciudad o categoría, o quitá la búsqueda."
                    : "Pronto vas a encontrar aquí los negocios de tu ciudad."}
              </EmptyDescription>
            </EmptyHeader>
            {filtered ? (
              <EmptyContent>
                <Link
                  href="/stores"
                  className={buttonVariants({
                    variant: "outline",
                    className: "h-11 rounded-full px-5",
                  })}
                >
                  Ver todas las tiendas
                </Link>
              </EmptyContent>
            ) : null}
          </Empty>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <p aria-live="polite">
                {directory.total === 1
                  ? "1 tienda"
                  : `${directory.total.toLocaleString("es-NI")} tiendas`}
              </p>
              {filters.near ? (
                <Link
                  href={hrefFor({ ...filters, near: null, page: 1 })}
                  className="inline-flex h-8 items-center gap-1 rounded-full bg-brand-cream px-3 text-brand-ink ring-1 ring-brand-line hover:bg-white focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  Cerca de vos
                  <X aria-hidden="true" className="size-3.5" />
                  <span className="sr-only">(quitar)</span>
                </Link>
              ) : null}
            </div>
            <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
              {directory.items.map((store) => (
                <DirectoryCard key={store.id} store={store} />
              ))}
            </ul>
            {pages > 1 ? <Pagination filters={filters} pages={pages} /> : null}
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
