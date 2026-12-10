"use client";

import { LoaderCircle, Package } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { EmptyProducts } from "@/components/empty-products";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  type CatalogCategory,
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
const categoryParam = "category";
const sortParam = "sort_order";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The category id in the URL, or null when missing or malformed. */
function readCategory(value: string | null): string | null {
  return value && uuidPattern.test(value) ? value.toLowerCase() : null;
}

/** The sort in the URL, or the default when missing or unknown. */
function readSort(value: string | null): CatalogSort {
  return value && Object.hasOwn(catalogSortLabels, value)
    ? (value as CatalogSort)
    : "name";
}

/** One product card: thumbnail, name and price. */
function ProductCard({ product }: { product: CatalogProduct }) {
  return (
    <li className="flex flex-col overflow-hidden rounded-2xl border border-brand-line bg-white shadow-[0_8px_24px_rgba(38,58,53,0.05)]">
      <div className="flex aspect-square items-center justify-center bg-brand-cream text-brand">
        {product.imageUrl ? (
          // biome-ignore lint/performance/noImgElement: images come from the storage host
          <img
            src={product.imageUrl}
            alt=""
            loading="lazy"
            className="size-full object-cover"
          />
        ) : (
          <Package aria-hidden="true" className="size-8 opacity-60" />
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <h3 className="line-clamp-2 text-sm font-medium text-brand-ink">
          {product.name}
        </h3>
        <p
          className={cn(
            "mt-auto text-sm font-semibold tabular-nums",
            product.price === null ? "text-muted-foreground" : "text-brand",
          )}
        >
          {product.price === null
            ? "Consultar precio"
            : formatProductPrice(product.price, product.currency)}
        </p>
      </div>
    </li>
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
      <ul className="hidden flex-col gap-0.5 md:flex">
        {options.map((option) => {
          const active = option.id === selected;
          return (
            <li key={option.id ?? allValue}>
              <button
                type="button"
                aria-current={active ? "true" : undefined}
                onClick={() => onSelect(option.id)}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors",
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
  const categoryId = readCategory(searchParams.get(categoryParam));
  const sort = readSort(searchParams.get(sortParam));

  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [allTotal, setAllTotal] = useState<number | null>(null);
  const [items, setItems] = useState<CatalogProduct[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // A new category or order, from a click or the back button, starts again
  // from the first page.
  const filterKey = `${categoryId ?? ""}|${sort}`;
  const [loadedKey, setLoadedKey] = useState(filterKey);
  if (loadedKey !== filterKey) {
    setLoadedKey(filterKey);
    setItems(null);
    setPage(1);
  }

  /** Puts the filters in the URL, leaving out the defaults. */
  function updateFilters(next: {
    categoryId?: string | null;
    sort?: CatalogSort;
  }) {
    const params = new URLSearchParams(searchParams.toString());
    const nextCategory =
      next.categoryId === undefined ? categoryId : next.categoryId;
    const nextSort = next.sort ?? sort;
    if (nextCategory) {
      params.set(categoryParam, nextCategory);
    } else {
      params.delete(categoryParam);
    }
    if (nextSort !== "name") {
      params.set(sortParam, nextSort);
    } else {
      params.delete(sortParam);
    }
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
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
        if (categoryId === null) {
          setAllTotal(result.total);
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
  }, [storeId, categoryId, sort, page]);

  // A store with no active products at all: nothing to browse.
  if (allTotal === 0 && categoryId === null) {
    return (
      <EmptyProducts description="Esta tienda todavía no publicó productos. Volvé a visitarla pronto." />
    );
  }

  const selectedName =
    categories.find((category) => category.id === categoryId)?.name ??
    "Todos los productos";

  return (
    <div className="grid gap-6 md:grid-cols-[13rem_minmax(0,1fr)]">
      <aside className="md:sticky md:top-24 md:self-start">
        <CategoryNav
          categories={categories}
          total={allTotal}
          selected={categoryId}
          onSelect={(next) => {
            if (next !== categoryId) {
              updateFilters({ categoryId: next });
            }
          }}
        />
      </aside>

      <section aria-labelledby="catalog-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <h2
              id="catalog-heading"
              className="font-serif text-2xl text-brand-ink"
            >
              {selectedName}
            </h2>
            {items !== null ? (
              <span className="text-sm text-muted-foreground">
                {total === 1 ? "1 producto" : `${total} productos`}
              </span>
            ) : null}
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
              className="h-10 w-full rounded-full bg-white px-4 sm:w-60"
            >
              <SelectValue>
                {(value: CatalogSort) => `Ordenar: ${catalogSortLabels[value]}`}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(catalogSortLabels) as CatalogSort[]).map(
                (value) => (
                  <SelectItem key={value} value={value}>
                    {catalogSortLabels[value]}
                  </SelectItem>
                ),
              )}
            </SelectContent>
          </Select>
        </div>

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        {items === null ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : items.length === 0 ? (
          <p className="rounded-2xl border border-brand-line bg-white px-4 py-8 text-center text-sm text-muted-foreground">
            No hay productos en esta categoría.
          </p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {items.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </ul>
        )}

        {items !== null && items.length < total ? (
          <div className="flex justify-center pt-2">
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
