"use client";

import {
  ChevronLeft,
  ChevronRight,
  Package,
  SearchX,
  Store,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { SoldOutBadge } from "@/components/sold-out-badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { listCategories } from "@/lib/catalog";
import {
  type CatalogSort,
  catalogSortLabels,
  formatProductPrice,
  type SearchPage,
  type SearchProduct,
  searchProducts,
} from "@/lib/products";
import { cn } from "@/lib/utils";

const pageSize = 24;
const searchParam = "q";
const categoryParam = "category";
const storeCategoryParam = "storeCategory";
const sortParam = "sort_order";
const pageParam = "page";
const priceMinParam = "priceMin";
const priceMaxParam = "priceMax";
const allValue = "all";

function readPage(value: string | null): number {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

/** Page numbers with gaps, so a long list stays a short row of buttons. */
function pageWindow(current: number, pages: number): (number | "gap")[] {
  if (pages <= 7) {
    return Array.from({ length: pages }, (_, index) => index + 1);
  }
  const numbers = new Set([1, pages, current - 1, current, current + 1]);
  const sorted = [...numbers]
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

function readPriceBound(value: string | null): number | null {
  if (!value) {
    return null;
  }
  const price = Number(value);
  return Number.isFinite(price) && price >= 0 ? price : null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function readCategory(value: string | null): string | null {
  const name = value?.trim().slice(0, 200) ?? "";
  return name || null;
}

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The store category id in the URL, or null when missing or malformed. */
function readStoreCategory(value: string | null): string | null {
  return value && uuidPattern.test(value) ? value.toLowerCase() : null;
}

function readSort(value: string | null, searching: boolean): CatalogSort {
  const fallback: CatalogSort = searching ? "relevance" : "name";
  if (!value || !Object.hasOwn(catalogSortLabels, value)) {
    return fallback;
  }
  return value === "relevance" && !searching ? "name" : (value as CatalogSort);
}

function withQuery(params: URLSearchParams): string {
  const query = params.toString();
  return query ? `/products?${query}` : "/products";
}

function ProductCard({ product }: { product: SearchProduct }) {
  return (
    <li>
      <Link
        href={`/products/${encodeURIComponent(product.id)}`}
        className="group flex h-full flex-col overflow-hidden rounded-2xl border border-brand-line bg-white shadow-[0_8px_24px_rgba(38,58,53,0.05)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_36px_rgba(38,58,53,0.12)] focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none motion-reduce:transition-none motion-reduce:hover:translate-y-0"
      >
        <div className="relative flex aspect-square items-center justify-center overflow-hidden bg-brand-cream text-brand">
          {product.imageUrl ? (
            // biome-ignore lint/performance/noImgElement: images come from the storage host
            <img
              src={product.imageUrl}
              alt=""
              loading="lazy"
              className="size-full object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            />
          ) : (
            <Package aria-hidden="true" className="size-8 opacity-60" />
          )}
          {product.soldOut ? <SoldOutBadge /> : null}
        </div>
        <div className="flex flex-1 flex-col gap-1 p-3 sm:p-4">
          <h3 className="line-clamp-2 text-sm leading-snug font-medium text-brand-ink group-hover:text-brand">
            {product.name}
          </h3>
          <p className="truncate text-xs text-muted-foreground">
            {product.storeName}
          </p>
          <p
            className={cn(
              "mt-auto pt-2 text-base font-semibold tabular-nums",
              product.price === null ? "text-muted-foreground" : "text-brand",
            )}
          >
            {product.price === null
              ? "Consultar precio"
              : formatProductPrice(product.price, product.currency)}
          </p>
        </div>
      </Link>
    </li>
  );
}

function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <ul
      aria-hidden="true"
      className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4"
    >
      {Array.from({ length: count }, (_, index) => (
        <li
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholders
          key={index}
          className="flex flex-col overflow-hidden rounded-2xl border border-brand-line bg-white"
        >
          <Skeleton className="aspect-square rounded-none" />
          <div className="flex flex-col gap-2 p-3 sm:p-4">
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="mt-2 h-5 w-1/3" />
          </div>
        </li>
      ))}
    </ul>
  );
}

function CategoryNav({
  categories,
  total,
  selected,
  onSelect,
}: {
  categories: { name: string; count: number }[];
  total: number | null;
  selected: string | null;
  onSelect: (category: string | null) => void;
}) {
  const options = [
    { name: null as string | null, label: "Todos", count: total },
    ...categories.map((category) => ({
      name: category.name as string | null,
      label: category.name,
      count: category.count as number | null,
    })),
  ];
  const label = (option: (typeof options)[number]) =>
    option.count !== null ? `${option.label} (${option.count})` : option.label;
  return (
    <div className="flex flex-col gap-2">
      <p className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        Categorías
      </p>
      <Select
        value={selected ?? allValue}
        onValueChange={(value) =>
          onSelect(value === allValue || value === null ? null : value)
        }
      >
        <SelectTrigger
          aria-label="Categoría"
          className="h-11 w-full rounded-full bg-white px-4 md:hidden"
        >
          <SelectValue>
            {(value: string | null) => {
              const option = options.find(
                (item) => (item.name ?? allValue) === value,
              );
              return option ? label(option) : "Todos";
            }}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem
              key={option.name ?? allValue}
              value={option.name ?? allValue}
            >
              {label(option)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <nav aria-label="Categorías de productos" className="hidden md:block">
        <ul className="flex flex-col gap-1">
          {options.map((option) => {
            const active = option.name === selected;
            return (
              <li key={option.name ?? allValue}>
                <button
                  type="button"
                  aria-current={active ? "true" : undefined}
                  onClick={() => onSelect(option.name)}
                  className={cn(
                    "flex min-h-10 w-full items-center justify-between gap-3 rounded-2xl px-3 py-2 text-left text-sm transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                    active
                      ? "bg-brand text-white"
                      : "text-brand-ink hover:bg-brand-cream",
                  )}
                >
                  <span className="truncate">{option.label}</span>
                  {option.count !== null ? (
                    <span
                      className={cn(
                        "text-xs tabular-nums",
                        active ? "text-white/80" : "text-muted-foreground",
                      )}
                    >
                      {option.count}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

function Pagination({
  page,
  pages,
  loading,
  onPage,
}: {
  page: number;
  pages: number;
  loading: boolean;
  onPage: (page: number) => void;
}) {
  return (
    <nav
      aria-label="Páginas"
      className="flex flex-wrap items-center justify-center gap-2 pt-4"
    >
      <Button
        type="button"
        variant="outline"
        className="h-11 rounded-full bg-white px-4"
        disabled={page <= 1 || loading}
        onClick={() => onPage(page - 1)}
      >
        <ChevronLeft aria-hidden data-icon="inline-start" />
        Anterior
      </Button>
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
          <Button
            key={item}
            type="button"
            variant={item === page ? "default" : "outline"}
            aria-current={item === page ? "page" : undefined}
            aria-label={`Página ${item}`}
            className={cn(
              "h-11 min-w-11 rounded-full px-0",
              item === page ? undefined : "bg-white",
            )}
            disabled={loading}
            onClick={() => onPage(item)}
          >
            {item}
          </Button>
        ),
      )}
      <Button
        type="button"
        variant="outline"
        className="h-11 rounded-full bg-white px-4"
        disabled={page >= pages || loading}
        onClick={() => onPage(page + 1)}
      >
        Siguiente
        <ChevronRight aria-hidden data-icon="inline-end" />
      </Button>
    </nav>
  );
}

function PriceSlider({
  bounds,
  selectedMin,
  selectedMax,
  onCommit,
}: {
  bounds: { min: number; max: number } | null;
  selectedMin: number | null;
  selectedMax: number | null;
  onCommit: (price: { min: number; max: number } | null) => void;
}) {
  const domainMin = bounds ? Math.floor(bounds.min) : 0;
  const domainMax = bounds ? Math.ceil(bounds.max) : 0;
  const ranged = bounds !== null && domainMax > domainMin;
  const valueMin = ranged
    ? clamp(selectedMin ?? domainMin, domainMin, domainMax)
    : domainMin;
  const valueMax = ranged
    ? clamp(Math.max(selectedMax ?? domainMax, valueMin), valueMin, domainMax)
    : domainMax;
  const boundsKey = `${domainMin}|${domainMax}|${valueMin}|${valueMax}`;
  const [draftKey, setDraftKey] = useState(boundsKey);
  const [draft, setDraft] = useState<[number, number] | null>(null);
  if (draftKey !== boundsKey) {
    setDraftKey(boundsKey);
    setDraft(null);
  }
  if (!bounds) {
    return null;
  }
  const shownMin = draft?.[0] ?? valueMin;
  const shownMax = draft?.[1] ?? valueMax;
  const amount = (value: number) => formatProductPrice(value, "NIO");
  return (
    <div className="flex flex-col gap-3">
      <Separator />
      <p
        id="price-filter-label"
        className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
      >
        Precio
      </p>
      {ranged ? (
        <div className="flex flex-col gap-3 px-1">
          <Slider
            aria-labelledby="price-filter-label"
            min={domainMin}
            max={domainMax}
            step={1}
            value={[shownMin, shownMax]}
            thumbLabels={["Precio mínimo", "Precio máximo"]}
            onValueChange={(value) => {
              const next = Array.isArray(value) ? value : [value];
              const min = next[0];
              const max = next[1];
              if (min !== undefined && max !== undefined) {
                setDraft([min, max]);
              }
            }}
            onValueCommitted={(value) => {
              const next = Array.isArray(value) ? value : [value];
              const min = next[0];
              const max = next[1];
              if (min === undefined || max === undefined) {
                return;
              }
              onCommit(
                min <= domainMin && max >= domainMax ? null : { min, max },
              );
            }}
          />
          <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground tabular-nums">
            <span>{amount(shownMin)}</span>
            <span>{amount(shownMax)}</span>
          </div>
        </div>
      ) : (
        <p className="px-1 text-sm text-brand-ink tabular-nums">
          {amount(bounds.min)}
        </p>
      )}
    </div>
  );
}

/** Marketplace search results: product cards, a category filter and a sort. */
export function ProductSearch() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const q = (searchParams.get(searchParam) ?? "").trim().slice(0, 200);
  const category = readCategory(searchParams.get(categoryParam));
  const storeCategory = readStoreCategory(searchParams.get(storeCategoryParam));
  const priceMin = readPriceBound(searchParams.get(priceMinParam));
  const priceMax = readPriceBound(searchParams.get(priceMaxParam));
  const sort = readSort(searchParams.get(sortParam), q !== "");
  const page = readPage(searchParams.get(pageParam));

  const [facets, setFacets] = useState<SearchPage["facets"] | null>(null);
  const [items, setItems] = useState<SearchProduct[] | null>(null);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [storeCategoryName, setStoreCategoryName] = useState<string | null>(
    null,
  );
  const filterKey = `${q}|${category ?? ""}|${storeCategory ?? ""}|${priceMin ?? ""}|${priceMax ?? ""}|${sort}`;
  const [loadedKey, setLoadedKey] = useState(filterKey);
  if (loadedKey !== filterKey) {
    setLoadedKey(filterKey);
    setItems(null);
  }

  // The store category's name for the heading; the id alone says nothing.
  useEffect(() => {
    setStoreCategoryName(null);
    if (!storeCategory) {
      return;
    }
    let active = true;
    listCategories()
      .then((all) => {
        if (active) {
          setStoreCategoryName(
            all.find((item) => item.id === storeCategory)?.name ?? null,
          );
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [storeCategory]);

  useEffect(() => {
    document.title = q ? `${q} · Productos · Chatel` : "Productos · Chatel";
  }, [q]);

  function updateFilters(next: {
    category?: string | null;
    price?: { min: number; max: number } | null;
    sort?: CatalogSort;
  }) {
    const params = new URLSearchParams(searchParams.toString());
    const nextCategory = next.category === undefined ? category : next.category;
    const nextPrice =
      next.price === undefined
        ? priceMin === null && priceMax === null
          ? null
          : { min: priceMin, max: priceMax }
        : next.price;
    const nextSort = next.sort ?? sort;
    const defaultSort: CatalogSort = q ? "relevance" : "name";
    if (q) {
      params.set(searchParam, q);
    } else {
      params.delete(searchParam);
    }
    if (nextCategory) {
      params.set(categoryParam, nextCategory);
    } else {
      params.delete(categoryParam);
    }
    if (nextPrice?.min != null) {
      params.set(priceMinParam, String(nextPrice.min));
    } else {
      params.delete(priceMinParam);
    }
    if (nextPrice?.max != null) {
      params.set(priceMaxParam, String(nextPrice.max));
    } else {
      params.delete(priceMaxParam);
    }
    if (nextSort === defaultSort) {
      params.delete(sortParam);
    } else {
      params.set(sortParam, nextSort);
    }
    params.delete(pageParam);
    router.push(withQuery(params), { scroll: false });
  }

  function goToPage(next: number) {
    const params = new URLSearchParams(searchParams.toString());
    if (next <= 1) {
      params.delete(pageParam);
    } else {
      params.set(pageParam, String(next));
    }
    router.push(withQuery(params));
  }

  // router and the current query string are only used to correct a page past the end.
  // Listing them would refetch on every render.
  // biome-ignore lint/correctness/useExhaustiveDependencies: page correction must not refetch
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    searchProducts({
      page,
      pageSize,
      q: q || undefined,
      category: category ?? undefined,
      storeCategory: storeCategory ?? undefined,
      priceMin: priceMin ?? undefined,
      priceMax: priceMax ?? undefined,
      sort,
    })
      .then((result) => {
        if (!active) {
          return;
        }
        const lastPage = Math.max(1, Math.ceil(result.total / pageSize));
        if (page > lastPage) {
          const params = new URLSearchParams(searchParams.toString());
          if (lastPage <= 1) {
            params.delete(pageParam);
          } else {
            params.set(pageParam, String(lastPage));
          }
          router.push(withQuery(params));
          return;
        }
        setItems(result.items);
        setTotal(result.total);
        setFacets(result.facets);
      })
      .catch(() => {
        if (active) {
          setError("No se pudieron cargar los productos.");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [q, category, storeCategory, priceMin, priceMax, sort, page]);

  function clearStoreCategory() {
    const params = new URLSearchParams(searchParams.toString());
    params.delete(storeCategoryParam);
    params.delete(pageParam);
    router.push(withQuery(params), { scroll: false });
  }

  function showEverything() {
    const params = new URLSearchParams();
    if (sort !== "name" && sort !== "relevance") {
      params.set(sortParam, sort);
    }
    router.push(withQuery(params), { scroll: false });
  }

  const categories = Object.entries(facets?.categories ?? {})
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "es"));
  if (category && !categories.some((item) => item.name === category)) {
    categories.push({ name: category, count: 0 });
  }
  const sortOptions = (Object.keys(catalogSortLabels) as CatalogSort[]).filter(
    (value) => value !== "relevance" || q,
  );

  return (
    <div className="grid gap-6 md:grid-cols-[17rem_minmax(0,1fr)] md:gap-8">
      <aside className="md:sticky md:top-24 md:self-start">
        <div className="flex flex-col gap-5 rounded-3xl border border-brand-line bg-white p-4 shadow-[0_12px_40px_rgba(38,58,53,0.06)]">
          <p className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Filtros
          </p>
          <CategoryNav
            categories={categories}
            total={facets?.total ?? null}
            selected={category}
            onSelect={(next) => {
              if (next !== category) {
                updateFilters({ category: next });
              }
            }}
          />
          <PriceSlider
            bounds={facets?.price ?? null}
            selectedMin={priceMin}
            selectedMax={priceMax}
            onCommit={(next) => updateFilters({ price: next })}
          />
        </div>
      </aside>
      <section aria-labelledby="search-heading" className="flex flex-col gap-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <h1
              id="search-heading"
              className="truncate font-serif text-2xl text-brand-ink sm:text-3xl"
            >
              {category ?? storeCategoryName ?? "Productos"}
            </h1>
            {storeCategory ? (
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-cream px-3 py-1 text-brand-ink ring-1 ring-brand-line">
                  <Store aria-hidden="true" className="size-3.5 text-brand" />
                  Tiendas de {storeCategoryName ?? "esta categoría"}
                  <button
                    type="button"
                    aria-label="Quitar filtro de tiendas"
                    onClick={clearStoreCategory}
                    className="-mr-1 rounded-full p-0.5 hover:bg-white focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                  >
                    <X aria-hidden="true" className="size-3.5" />
                  </button>
                </span>
              </p>
            ) : null}
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {items === null
                ? "Buscando productos…"
                : `${total === 1 ? "1 producto" : `${total} productos`}${
                    q ? ` para “${q}”` : ""
                  }`}
            </p>
          </div>
          <Select
            value={sort}
            onValueChange={(value) => {
              if (value && value !== sort) {
                updateFilters({ sort: value as CatalogSort });
              }
            }}
          >
            <SelectTrigger
              aria-label="Ordenar productos"
              className="h-11 w-full rounded-full bg-white px-4 sm:w-64"
            >
              <SelectValue>
                {(value: CatalogSort) => `Ordenar: ${catalogSortLabels[value]}`}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {sortOptions.map((value) => (
                <SelectItem key={value} value={value}>
                  {catalogSortLabels[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        {items === null ? (
          <ProductGridSkeleton />
        ) : items.length === 0 ? (
          <Empty className="rounded-3xl border border-dashed border-brand-line bg-white px-6 py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SearchX aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>
                {q
                  ? `Sin resultados para “${q}”`
                  : category || storeCategory
                    ? "Nada en esta categoría"
                    : "Nada en este rango de precio"}
              </EmptyTitle>
              <EmptyDescription>
                {q
                  ? "Revisá cómo está escrito, probá con otra palabra o buscá en todas las categorías."
                  : category || storeCategory
                    ? "Esta categoría no tiene productos por ahora."
                    : "Mové el rango de precio o mirá todos los productos."}
              </EmptyDescription>
            </EmptyHeader>
            {q ||
            category ||
            storeCategory ||
            priceMin !== null ||
            priceMax !== null ? (
              <EmptyContent>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 rounded-full px-5"
                  onClick={showEverything}
                >
                  Ver todos los productos
                </Button>
              </EmptyContent>
            ) : null}
          </Empty>
        ) : (
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
            {items.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </ul>
        )}

        {items !== null && total > 0 ? (
          <Pagination
            page={page}
            pages={Math.max(1, Math.ceil(total / pageSize))}
            loading={loading}
            onPage={goToPage}
          />
        ) : null}
      </section>
    </div>
  );
}
