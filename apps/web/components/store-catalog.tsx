"use client";

import { LoaderCircle, Package } from "lucide-react";
import { useEffect, useState } from "react";
import { EmptyProducts } from "@/components/empty-products";
import { Button } from "@/components/ui/button";
import {
  type CatalogCategory,
  type CatalogProduct,
  formatProductPrice,
  listCatalogCategories,
  listCatalogProducts,
} from "@/lib/products";
import { cn } from "@/lib/utils";

const pageSize = 24;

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

/** "All" plus the store's categories; a column on wide screens, chips on phones. */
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
  return (
    <nav aria-label="Categorías de productos">
      <ul className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 md:mx-0 md:flex-col md:gap-0.5 md:overflow-visible md:px-0">
        {options.map((option) => {
          const active = option.id === selected;
          return (
            <li key={option.id ?? "all"} className="shrink-0">
              <button
                type="button"
                aria-current={active ? "true" : undefined}
                onClick={() => onSelect(option.id)}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-full border px-4 py-2 text-left text-sm transition-colors md:rounded-xl md:border-transparent md:px-3",
                  active
                    ? "border-brand bg-brand text-white md:border-transparent"
                    : "border-brand-line bg-white text-brand-ink hover:bg-brand-cream md:bg-transparent",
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
 */
export function StoreCatalog({ storeId }: { storeId: string }) {
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [allTotal, setAllTotal] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [items, setItems] = useState<CatalogProduct[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
  }, [storeId, categoryId, page]);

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
            if (next === categoryId) {
              return;
            }
            // A new category starts again from the first page.
            setCategoryId(next);
            setItems(null);
            setPage(1);
          }}
        />
      </aside>

      <section aria-labelledby="catalog-heading" className="space-y-4">
        <div className="flex items-baseline justify-between gap-3">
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
