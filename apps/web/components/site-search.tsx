"use client";

import { LoaderCircle, Package, Search } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  formatProductPrice,
  type SearchProduct,
  suggestProducts,
} from "@/lib/products";
import { cn } from "@/lib/utils";

const previewLimit = 10;
const searchDelayMs = 300;

function resultsHref(q: string): string {
  return `/products?q=${encodeURIComponent(q)}`;
}

/** Navbar search: ten product suggestions, and Enter opens the results page. */
export function SiteSearch({ className }: { className?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const q = (searchParams.get("q") ?? "").trim().slice(0, 200);
  const [draft, setDraft] = useState(q);
  const [draftSource, setDraftSource] = useState(q);
  if (draftSource !== q) {
    setDraftSource(q);
    setDraft(q);
  }

  const inputId = useId();
  const listId = `${inputId}-suggestions`;
  const rootRef = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<SearchProduct[]>([]);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    const term = draft.trim();
    if (!term) {
      setItems([]);
      setError(null);
      setLoading(false);
      setOpen(false);
      return;
    }
    const id = ++requestId.current;
    const timer = setTimeout(() => {
      setLoading(true);
      suggestProducts(term)
        .then((next) => {
          if (requestId.current !== id) {
            return;
          }
          setItems(next.slice(0, previewLimit));
          setError(null);
          setOpen(true);
        })
        .catch(() => {
          if (requestId.current !== id) {
            return;
          }
          setItems([]);
          setError("No se pudo buscar. Probá de nuevo.");
          setOpen(true);
        })
        .finally(() => {
          if (requestId.current === id) {
            setLoading(false);
          }
        });
    }, searchDelayMs);
    return () => clearTimeout(timer);
  }, [draft]);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  function goToResults(value: string) {
    const term = value.trim().slice(0, 200);
    if (!term) {
      return;
    }
    setOpen(false);
    if (term !== q) {
      router.push(resultsHref(term));
    }
  }

  const showPreview = open && draft.trim().length > 0;

  return (
    <search
      ref={rootRef}
      data-tour="search"
      className={cn("relative min-w-0", className)}
    >
      <form
        action="/products"
        className="relative"
        onSubmit={(event) => {
          event.preventDefault();
          goToResults(draft);
        }}
      >
        <Label htmlFor={inputId} className="sr-only">
          Buscar
        </Label>
        <button
          type="submit"
          aria-label="Buscar"
          className="absolute top-1/2 left-1 z-10 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-white hover:text-brand focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          {loading ? (
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          ) : (
            <Search aria-hidden="true" className="size-4" />
          )}
        </button>
        <Input
          id={inputId}
          name="q"
          type="search"
          aria-expanded={showPreview}
          aria-controls={listId}
          value={draft}
          maxLength={200}
          placeholder="Buscá productos, tiendas o categorías"
          autoComplete="off"
          className="h-11 rounded-full border-brand-line bg-brand-cream pr-4 pl-11 [&::-webkit-search-cancel-button]:hidden"
          onChange={(event) => setDraft(event.target.value)}
          onFocus={() => {
            if (draft.trim() && (items.length > 0 || error)) {
              setOpen(true);
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setOpen(false);
            }
          }}
        />
      </form>
      {showPreview ? (
        <ul
          id={listId}
          aria-label="Sugerencias de productos"
          className="absolute top-full z-30 mt-2 max-h-96 w-full overflow-y-auto rounded-2xl border border-brand-line bg-white p-1 shadow-[0_16px_40px_rgba(38,58,53,0.16)]"
        >
          {error ? (
            <li className="px-3 py-2 text-sm text-destructive" role="alert">
              {error}
            </li>
          ) : items.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted-foreground">
              {loading ? "Buscando…" : "Sin productos con esa búsqueda."}
            </li>
          ) : (
            items.map((product) => (
              <li key={product.id}>
                <Link
                  href={`/products/${encodeURIComponent(product.id)}`}
                  className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-brand-cream focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                  onClick={() => setOpen(false)}
                >
                  <SuggestionImage product={product} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-brand-ink">
                      {product.name}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {product.storeName}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-semibold text-brand tabular-nums">
                    {product.price === null
                      ? "Consultar"
                      : formatProductPrice(product.price, product.currency)}
                  </span>
                </Link>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </search>
  );
}

function SuggestionImage({ product }: { product: SearchProduct }) {
  if (!product.imageUrl) {
    return (
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-cream text-brand">
        <Package aria-hidden="true" className="size-4 opacity-60" />
      </span>
    );
  }
  return (
    // biome-ignore lint/performance/noImgElement: product images come from the storage host
    <img
      src={product.imageUrl}
      alt=""
      className="size-10 shrink-0 rounded-lg object-cover"
    />
  );
}
