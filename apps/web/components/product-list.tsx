"use client";

import {
  Archive,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  LoaderCircle,
  MoreVertical,
  Package,
  Pencil,
  Search,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useId, useState } from "react";
import { EmptyProducts } from "@/components/empty-products";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PageResult, StoreRecord } from "@/lib/catalog";
import { listMyStores } from "@/lib/catalog";
import {
  listProductCategories,
  type ProductCategory,
} from "@/lib/product-categories";
import {
  deleteProduct,
  formatProductPrice,
  listStoreProducts,
  type ProductRecord,
  type ProductStatus,
  productErrorMessage,
  productStatusLabels,
  updateProduct,
} from "@/lib/products";
import { cn } from "@/lib/utils";

const pageSize = 20;
const searchDelayMs = 300;

type StatusFilter = ProductStatus | "ALL";

const allCategories = "ALL";

const filters: { value: StatusFilter; label: string }[] = [
  { value: "ALL", label: "Todos" },
  { value: "ACTIVE", label: "Activos" },
  { value: "DRAFT", label: "Borradores" },
  { value: "ARCHIVED", label: "Archivados" },
];

const statusTone: Record<ProductStatus, string> = {
  ACTIVE: "bg-emerald-50 text-emerald-800 border-emerald-200",
  DRAFT: "bg-brand-cream text-brand-ink border-brand-line",
  ARCHIVED: "bg-muted text-muted-foreground border-border",
};

function ProductStatusBadge({ status }: { status: ProductStatus }) {
  return (
    <Badge variant="outline" className={statusTone[status]}>
      {productStatusLabels[status]}
    </Badge>
  );
}

/** A product row's menu: edit, change status, delete. */
function ProductActions({
  product,
  busy,
  onStatus,
  onDelete,
}: {
  product: ProductRecord;
  busy: boolean;
  onStatus: (status: ProductStatus) => void;
  onDelete: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Opciones de ${product.name}`}
        disabled={busy}
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon" }),
          "shrink-0 rounded-full",
        )}
      >
        {busy ? (
          <LoaderCircle aria-hidden="true" className="animate-spin" />
        ) : (
          <MoreVertical aria-hidden="true" />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem
          render={<Link href={`/dashboard/products/${product.id}/edit`} />}
        >
          <Pencil />
          Editar
        </DropdownMenuItem>
        {product.status !== "ACTIVE" ? (
          <DropdownMenuItem onClick={() => onStatus("ACTIVE")}>
            <Eye />
            Activar
          </DropdownMenuItem>
        ) : null}
        {product.status !== "DRAFT" ? (
          <DropdownMenuItem onClick={() => onStatus("DRAFT")}>
            <EyeOff />
            Pasar a borrador
          </DropdownMenuItem>
        ) : null}
        {product.status !== "ARCHIVED" ? (
          <DropdownMenuItem onClick={() => onStatus("ARCHIVED")}>
            <Archive />
            Archivar
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={onDelete}>
          <Trash2 />
          Eliminar
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * The owner's products of every status, with a status filter, a search by
 * name or SKU, and pages of 20.
 */
export function ProductList({ emptyAction }: { emptyAction?: ReactNode }) {
  const searchId = useId();
  const [stores, setStores] = useState<StoreRecord[] | null>(null);
  const [storeId, setStoreId] = useState<string | null>(null);
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [categoryId, setCategoryId] = useState<string>(allCategories);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<PageResult<ProductRecord> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [working, setWorking] = useState<Set<string>>(new Set());
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ProductRecord | null>(null);
  const [deletePending, setDeletePending] = useState(false);

  useEffect(() => {
    let active = true;
    listMyStores()
      .then((items) => {
        if (active) {
          setStores(items);
          setStoreId(items[0]?.id ?? null);
          if (items.length === 0) {
            setLoading(false);
          }
        }
      })
      .catch(() => {
        if (active) {
          setError("No se pudo cargar tu tienda.");
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // The store's categories, for the filter. Without them there is no filter.
  useEffect(() => {
    if (!storeId) {
      return;
    }
    let active = true;
    setCategories([]);
    setCategoryId(allCategories);
    listProductCategories(storeId)
      .then((items) => {
        if (active) {
          setCategories(items);
        }
      })
      .catch(() => {
        // The list works without the filter.
      });
    return () => {
      active = false;
    };
  }, [storeId]);

  // Search after the owner stops typing, from the first page.
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, searchDelayMs);
    return () => clearTimeout(timer);
  }, [search]);

  // reloadKey re-runs this after a product is changed from its menu.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey only re-runs the effect.
  useEffect(() => {
    if (!storeId) {
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    listStoreProducts(storeId, {
      page,
      pageSize,
      status: status === "ALL" ? undefined : status,
      q: query || undefined,
      categoryId: categoryId === allCategories ? undefined : categoryId,
    })
      .then((next) => {
        if (active) {
          setResult(next);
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
  }, [storeId, status, query, categoryId, page, reloadKey]);

  async function changeStatus(product: ProductRecord, next: ProductStatus) {
    setActionError(null);
    setWorking((current) => new Set(current).add(product.id));
    try {
      await updateProduct(product.id, { status: next });
      setReloadKey((key) => key + 1);
    } catch (caught) {
      setActionError(
        next === "ACTIVE" && product.price === null
          ? `"${product.name}" necesita un precio para activarse. Editalo y agregá el precio.`
          : productErrorMessage(caught, "No se pudo cambiar el estado."),
      );
    } finally {
      setWorking((current) => {
        const rest = new Set(current);
        rest.delete(product.id);
        return rest;
      });
    }
  }

  async function confirmDelete() {
    if (!deleting) {
      return;
    }
    setDeletePending(true);
    setActionError(null);
    try {
      await deleteProduct(deleting.id);
      setDeleting(null);
      // The last product of a page: go back one.
      if (result && result.items.length === 1 && page > 1) {
        setPage((current) => current - 1);
      } else {
        setReloadKey((key) => key + 1);
      }
    } catch (caught) {
      setActionError(
        productErrorMessage(caught, "No se pudo eliminar el producto."),
      );
      setDeleting(null);
    } finally {
      setDeletePending(false);
    }
  }

  if (stores && stores.length === 0) {
    return (
      <EmptyProducts
        description="Primero creá tu tienda; después podés agregar o importar productos."
        action={
          <Link
            href="/dashboard/store"
            className={cn(
              buttonVariants({ variant: "outline" }),
              "mt-1 h-10 rounded-full bg-white px-5",
            )}
          >
            Ir a mi tienda
          </Link>
        }
      />
    );
  }

  const filtered =
    status !== "ALL" || query !== "" || categoryId !== allCategories;
  const storeEmpty = result !== null && result.total === 0 && !filtered;
  const pages = result ? Math.max(1, Math.ceil(result.total / pageSize)) : 1;

  if (storeEmpty) {
    return (
      <EmptyProducts
        description="¿Ya tenés tu catálogo en Excel, CSV o fotos? Importalo y revisá los productos antes de guardarlos."
        action={emptyAction}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {stores && stores.length > 1 ? (
          <Select
            value={storeId}
            onValueChange={(value) => {
              setStoreId(value);
              setPage(1);
            }}
          >
            <SelectTrigger
              aria-label="Tienda"
              className="h-10 w-full rounded-full bg-white sm:w-56"
            >
              <SelectValue placeholder="Elegí una tienda">
                {(value: string | null) =>
                  stores.find((store) => store.id === value)?.name ??
                  "Elegí una tienda"
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {stores.map((store) => (
                <SelectItem key={store.id} value={store.id}>
                  {store.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}

        <fieldset className="flex flex-wrap gap-1.5">
          <legend className="sr-only">Estado</legend>
          {filters.map((filter) => (
            <Button
              key={filter.value}
              type="button"
              size="sm"
              variant={status === filter.value ? "default" : "outline"}
              aria-pressed={status === filter.value}
              className="rounded-full"
              onClick={() => {
                setStatus(filter.value);
                setPage(1);
              }}
            >
              {filter.label}
            </Button>
          ))}
        </fieldset>

        {categories.length > 0 ? (
          <Select
            value={categoryId}
            onValueChange={(value) => {
              setCategoryId(value ?? allCategories);
              setPage(1);
            }}
          >
            <SelectTrigger
              aria-label="Categoría"
              className="h-10 w-full rounded-full bg-white sm:w-48"
            >
              <SelectValue>
                {(value: string | null) =>
                  categories.find((category) => category.id === value)?.name ??
                  "Todas las categorías"
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={allCategories}>
                Todas las categorías
              </SelectItem>
              {categories.map((category) => (
                <SelectItem key={category.id} value={category.id}>
                  {category.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}

        <div className="relative w-full sm:ml-auto sm:w-64">
          <label htmlFor={searchId} className="sr-only">
            Buscar por nombre o código
          </label>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            id={searchId}
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por nombre o código"
            className="h-10 rounded-full bg-white pl-9"
          />
        </div>
      </div>

      {error || actionError ? (
        <p role="alert" className="text-sm text-destructive">
          {error ?? actionError}
        </p>
      ) : null}

      {result === null ? (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      ) : result.items.length === 0 ? (
        <p className="rounded-2xl border border-brand-line bg-white px-4 py-8 text-center text-sm text-muted-foreground">
          Ningún producto coincide con este filtro.
        </p>
      ) : (
        <ul
          aria-busy={loading}
          className={cn(
            "divide-y divide-brand-line rounded-2xl border border-brand-line bg-white transition-opacity",
            loading && "opacity-60",
          )}
        >
          {result.items.map((product) => (
            <li key={product.id} className="flex items-center gap-3 px-4 py-3">
              <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-brand-cream text-brand">
                {product.imageUrl ? (
                  // biome-ignore lint/performance/noImgElement: images come from several storage hosts
                  <img
                    src={product.imageUrl}
                    alt=""
                    className="size-full object-cover"
                  />
                ) : (
                  <Package aria-hidden="true" className="size-5" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <Link
                  href={`/dashboard/products/${product.id}/edit`}
                  className="block truncate font-medium text-brand-ink underline-offset-4 hover:underline"
                >
                  {product.name}
                </Link>
                <span className="block truncate text-sm text-muted-foreground">
                  {[
                    product.categoryName,
                    product.sku ? `Código ${product.sku}` : null,
                    product.stock !== null
                      ? `${product.stock} en existencia`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "Sin código"}
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-4">
                <span
                  className={cn(
                    "text-sm font-medium tabular-nums",
                    product.price === null && "text-muted-foreground",
                  )}
                >
                  {formatProductPrice(product.price, product.currency)}
                </span>
                <ProductStatusBadge status={product.status} />
              </span>
              <ProductActions
                product={product}
                busy={working.has(product.id)}
                onStatus={(next) => void changeStatus(product, next)}
                onDelete={() => setDeleting(product)}
              />
            </li>
          ))}
        </ul>
      )}

      {result ? (
        <nav
          aria-label="Páginas"
          className="flex items-center justify-between gap-3 text-sm text-muted-foreground"
        >
          <span>
            {result.total} {result.total === 1 ? "producto" : "productos"} ·
            página {page} de {pages}
          </span>
          <span className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-full"
              disabled={page <= 1 || loading}
              onClick={() => setPage((current) => current - 1)}
            >
              <ChevronLeft aria-hidden="true" />
              Anterior
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-full"
              disabled={page >= pages || loading}
              onClick={() => setPage((current) => current + 1)}
            >
              Siguiente
              <ChevronRight aria-hidden="true" />
            </Button>
          </span>
        </nav>
      ) : null}

      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open && !deletePending) {
            setDeleting(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Eliminar este producto?</DialogTitle>
            <DialogDescription>
              {deleting
                ? `"${deleting.name}" deja de aparecer en tu catálogo y en tu tienda. Si solo querés ocultarlo, archivalo.`
                : null}
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              disabled={deletePending}
              onClick={() => setDeleting(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="rounded-full"
              disabled={deletePending}
              onClick={() => void confirmDelete()}
            >
              {deletePending ? "Eliminando…" : "Eliminar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
