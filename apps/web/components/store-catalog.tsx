"use client";

import { LoaderCircle, Package, Search, SearchX, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { EmptyProducts } from "@/components/empty-products";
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
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  type CatalogCategory,
  type CatalogPage,
  type CatalogProduct,
  type CatalogSort,
  catalogSortLabels,
  formatProductPrice,
  listCatalogCategories,
  listCatalogProducts,
} from "@/lib/products";
import { cn } from "@/lib/utils";

const pageSize = 24;

/** The URL's query parameters for the catalog filters. */
const searchParam = "q";
const categoryParam = "category";
const sortParam = "sort_order";

/** Waits this long after the last keystroke before searching. */
const searchDelayMs = 300;

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The category id in the URL, or null when missing or malformed. */
function readCategory(value: string | null): string | null {
  return value && uuidPattern.test(value) ? value.toLowerCase() : null;
}

/**
 * The sort in the URL, or the default when missing or unknown: relevance
 * while searching, by name otherwise. Relevance means nothing without a
 * search, so it falls back to name.
 */
function readSort(value: string | null, searching: boolean): CatalogSort {
  const fallback: CatalogSort = searching ? "relevance" : "name";
  if (!value || !Object.hasOwn(catalogSortLabels, value)) {
    return fallback;
  }
  return value === "relevance" && !searching ? "name" : (value as CatalogSort);
}

function withQuery(pathname: string, params: URLSearchParams): string {
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/**
 * The catalog's search box. It keeps the search in the URL (`?q=`), so it
 * can sit anywhere on the store page, such as on the tab row, and the
 * catalog follows it. A new search goes back to ranking by relevance.
 */
export function StoreCatalogSearch({
  onSearch,
  className,
}: {
  /** Called when a search is sent, such as to show the products tab. */
  onSearch?: () => void;
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const q = (searchParams.get(searchParam) ?? "").trim().slice(0, 200);

  // What is typed; it reaches the URL a moment after typing stops.
  const [draft, setDraft] = useState(q);
  const [draftSource, setDraftSource] = useState(q);
  if (draftSource !== q) {
    setDraftSource(q);
    // The URL changed elsewhere, such as with the back button. A search the
    // box itself sent keeps what was typed, trailing space included.
    if (draft.trim() !== q) {
      setDraft(q);
    }
  }

  function search(value: string) {
    const nextQ = value.trim();
    if (nextQ === q) {
      return;
    }
    const params = new URLSearchParams(searchParams.toString());
    if (nextQ) {
      params.set(searchParam, nextQ);
    } else {
      params.delete(searchParam);
    }
    params.delete(sortParam);
    // Typing replaces the history entry instead of adding one per pause.
    router.replace(withQuery(pathname, params), { scroll: false });
    onSearch?.();
  }

  // Searches once typing pauses.
  useEffect(() => {
    if (draft.trim() === q) {
      return;
    }
    const timer = setTimeout(() => search(draft), searchDelayMs);
    return () => clearTimeout(timer);
  });

  return (
    <search className={className}>
      <InputGroup className="h-9 rounded-full px-1 bg-white">
        <InputGroupAddon className="pl-3">
          <Search aria-hidden="true" />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          value={draft}
          maxLength={200}
          placeholder="Buscar productos"
          aria-label="Buscar productos en esta tienda"
          className="text-base sm:text-sm [&::-webkit-search-cancel-button]:hidden"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              search(draft);
            }
          }}
        />
        {draft ? (
          <InputGroupAddon align="inline-end" className="pr-1">
            <InputGroupButton
              size="icon-sm"
              aria-label="Borrar búsqueda"
              className="rounded-full"
              onClick={() => {
                setDraft("");
                search("");
              }}
            >
              <X aria-hidden="true" />
            </InputGroupButton>
          </InputGroupAddon>
        ) : null}
      </InputGroup>
    </search>
  );
}

/** One product card: thumbnail, name and price, linking to its page. */
function ProductCard({ product }: { product: CatalogProduct }) {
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
        <div className="flex flex-1 flex-col gap-2 p-3 sm:p-4">
          <h3 className="line-clamp-2 text-sm leading-snug font-medium text-brand-ink group-hover:text-brand">
            {product.name}
          </h3>
          <p
            className={cn(
              "mt-auto text-base font-semibold tabular-nums",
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
/** Placeholder cards while a page of products loads. */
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

const allValue = "all";

/** "All" plus the store's categories; a select on phones, a column on wider screens. */
function CategoryNav({
  categories,
  total,
  selected,
  onSelect,
}: {
  categories: CatalogCategory[];
  total: number | null;
  selected: string | null;
  onSelect: (categoryId: string | null) => void;
}) {
  const options = [
    { id: null, name: "Todos", count: total },
    ...categories.map((category) => ({
      id: category.id as string | null,
      name: category.name,
      count: category.productCount as number | null,
    })),
  ];
  const label = (option: (typeof options)[number]) =>
    option.count !== null ? `${option.name} (${option.count})` : option.name;
  return (
    <nav aria-label="Categorías de productos">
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
                (item) => (item.id ?? allValue) === value,
              );
              return option ? label(option) : "Todos";
            }}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem
              key={option.id ?? allValue}
              value={option.id ?? allValue}
            >
              {label(option)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="hidden rounded-3xl border border-brand-line bg-white p-2 shadow-[0_12px_40px_rgba(38,58,53,0.06)] md:block">
        <p className="px-3 pt-2 pb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Categorías
        </p>
        <ul className="flex flex-col gap-1">
          {options.map((option) => {
            const active = option.id === selected;
            return (
              <li key={option.id ?? allValue}>
                <button
                  type="button"
                  aria-current={active ? "true" : undefined}
                  onClick={() => onSelect(option.id)}
                  className={cn(
                    "flex min-h-10 w-full items-center justify-between gap-3 rounded-2xl px-3 py-2 text-left text-sm transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                    active
                      ? "bg-brand text-white"
                      : "text-brand-ink hover:bg-brand-cream",
                  )}
                >
                  <span className="truncate">{option.name}</span>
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
      </div>
    </nav>
  );
}

/**
 * A store's public catalog: its active products as cards, filtered by
 * category from a sidebar. More products load on demand, 24 at a time.
 *
 * The category and the order live in the URL (`?category=<id>&sort_order=
 * price_asc`), so a filtered view can be shared, reloaded, or reached with
 * the browser's back button.
 */
export function StoreCatalog({ storeId }: { storeId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const q = (searchParams.get(searchParam) ?? "").trim().slice(0, 200);
  const categoryId = readCategory(searchParams.get(categoryParam));
  const sort = readSort(searchParams.get(sortParam), q !== "");

  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [facets, setFacets] = useState<CatalogPage["facets"] | null>(null);
  // Whether the store has any active product at all, from an unfiltered load.
  const [storeEmpty, setStoreEmpty] = useState(false);

  const [items, setItems] = useState<CatalogProduct[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // A new search, category or order, from the page or the back button,
  // starts again from the first page.
  const filterKey = `${q}|${categoryId ?? ""}|${sort}`;
  const [loadedKey, setLoadedKey] = useState(filterKey);
  if (loadedKey !== filterKey) {
    setLoadedKey(filterKey);
    setItems(null);
    setPage(1);
  }

  /** Puts the category and order in the URL, leaving out the defaults. */
  function updateFilters(next: {
    categoryId?: string | null;
    sort?: CatalogSort;
  }) {
    const params = new URLSearchParams(searchParams.toString());
    const nextCategory =
      next.categoryId === undefined ? categoryId : next.categoryId;
    const nextSort = next.sort ?? sort;
    const defaultSort: CatalogSort = q ? "relevance" : "name";
    for (const [key, value] of [
      [categoryParam, nextCategory],
      [sortParam, nextSort === defaultSort ? null : nextSort],
    ] as const) {
      if (value) {
        params.set(key, value);
      } else {
        params.delete(key);
      }
    }
    router.push(withQuery(pathname, params), { scroll: false });
  }

  useEffect(() => {
    let active = true;
    listCatalogCategories(storeId)
      .then((next) => {
        if (active) {
          setCategories(next);
        }
      })
      .catch(() => {
        // The products still show without the category list.
      });
    return () => {
      active = false;
    };
  }, [storeId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    listCatalogProducts(storeId, {
      page,
      pageSize,
      q: q || undefined,
      categoryId: categoryId ?? undefined,
      sort,
    })
      .then((result) => {
        if (!active) {
          return;
        }
        setItems((current) =>
          page === 1 ? result.items : [...(current ?? []), ...result.items],
        );
        setTotal(result.total);
        setFacets(result.facets);
        if (!q) {
          setStoreEmpty(result.facets.total === 0);
        }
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
  }, [storeId, q, categoryId, sort, page]);

  /** Leaves the search and the category, keeping the chosen order. */
  function showEverything() {
    const params = new URLSearchParams(searchParams.toString());
    params.delete(searchParam);
    params.delete(categoryParam);
    if (sort === "relevance") {
      params.delete(sortParam);
    }
    router.push(withQuery(pathname, params), { scroll: false });
  }

  // A store with no active products at all: nothing to browse.
  if (storeEmpty) {
    return (
      <EmptyProducts description="Esta tienda todavía no publicó productos. Volvé a visitarla pronto." />
    );
  }

  const selectedName =
    categories.find((category) => category.id === categoryId)?.name ??
    "Todos los productos";
  // Counts follow the search. While searching, categories without a match
  // are left out, unless one is selected.
  const shownCategories = categories
    .map((category) => ({
      ...category,
      productCount: facets
        ? (facets.categories[category.id] ?? 0)
        : category.productCount,
    }))
    .filter(
      (category) =>
        !q || category.productCount > 0 || category.id === categoryId,
    );
  const sortOptions = (Object.keys(catalogSortLabels) as CatalogSort[]).filter(
    (value) => value !== "relevance" || q,
  );

  return (
    <div className="grid gap-6 md:grid-cols-[15rem_minmax(0,1fr)] md:gap-8">
      <aside className="md:sticky md:top-24 md:self-start">
        <CategoryNav
          categories={shownCategories}
          total={facets?.total ?? null}
          selected={categoryId}
          onSelect={(next) => {
            if (next !== categoryId) {
              updateFilters({ categoryId: next });
            }
          }}
        />
      </aside>

      <section
        aria-labelledby="catalog-heading"
        className="flex flex-col gap-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <h2
              id="catalog-heading"
              className="truncate font-serif text-2xl text-brand-ink sm:text-3xl"
            >
              {selectedName}
            </h2>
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
                {q ? `Sin resultados para “${q}”` : "Nada en esta categoría"}
              </EmptyTitle>
              <EmptyDescription>
                {q
                  ? "Revisá cómo está escrito, probá con otra palabra o buscá en todas las categorías."
                  : "Esta categoría no tiene productos por ahora."}
              </EmptyDescription>
            </EmptyHeader>
            {q || categoryId ? (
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

        {items !== null && items.length < total ? (
          <div className="flex justify-center pt-4">
            <Button
              type="button"
              variant="outline"
              className="h-11 rounded-full bg-white px-6"
              disabled={loading}
              onClick={() => setPage((current) => current + 1)}
            >
              {loading ? (
                <LoaderCircle aria-hidden="true" className="animate-spin" />
              ) : null}
              Ver más productos
            </Button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
