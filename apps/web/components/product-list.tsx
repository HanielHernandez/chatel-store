"use client";

import {
  Archive,
  Eye,
  EyeOff,
  LoaderCircle,
  MoreVertical,
  Package,
  Pencil,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import {
  type Column,
  DataTable,
  Pagination,
} from "@/components/dashboard/data-table";
import {
  allValue,
  FilterPills,
  FilterSelect,
  SearchField,
  Toolbar,
} from "@/components/dashboard/filters";
import {
  StoreFilter,
  useStoreOptions,
} from "@/components/dashboard/store-filter";
import {
  useDebounced,
  usePagedList,
} from "@/components/dashboard/use-paged-list";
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
import {
  listProductCategories,
  type ProductCategory,
} from "@/lib/product-categories";
import {
  type AdminProductRecord,
  deleteProduct,
  formatProductPrice,
  listAllProducts,
  listStoreProducts,
  type ProductRecord,
  type ProductStatus,
  productErrorMessage,
  productStatusLabels,
  updateProduct,
} from "@/lib/products";
import { cn } from "@/lib/utils";

const pageSize = 20;

type StatusFilter = ProductStatus | typeof allValue;

/** A row; only an admin's rows name their store. */
type Row = ProductRecord & Partial<Pick<AdminProductRecord, "storeName">>;

const filters: { value: StatusFilter; label: string }[] = [
  { value: allValue, label: "Todos" },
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
 * Products of every status in a table, with store, status, category and
 * search filters. An owner sees one of their stores; an admin sees every
 * store's products, or one store's.
 */
export function ProductList({
  admin = false,
  emptyAction,
}: {
  admin?: boolean;
  emptyAction?: ReactNode;
}) {
  const { stores, error: storesError } = useStoreOptions(admin);
  const [chosenStore, setChosenStore] = useState<string | null>(null);
  const storeId = chosenStore ?? (admin ? allValue : (stores?.[0]?.id ?? null));
  const [status, setStatus] = useState<StatusFilter>(allValue);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [categoryId, setCategoryId] = useState<string>(allValue);
  const [search, setSearch] = useState("");
  const query = useDebounced(search.trim());
  const [page, setPage] = useState(1);
  const [working, setWorking] = useState<Set<string>>(new Set());
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ProductRecord | null>(null);
  const [deletePending, setDeletePending] = useState(false);

  // Categories belong to a store, so the filter needs one store picked.
  useEffect(() => {
    setCategories([]);
    setCategoryId(allValue);
    if (!storeId || storeId === allValue) {
      return;
    }
    let active = true;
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

  // A new search starts from the first page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the query changes.
  useEffect(() => {
    setPage(1);
  }, [query]);

  const load = useCallback(
    (nextPage: number) => {
      const filter = {
        page: nextPage,
        pageSize,
        status: status === allValue ? undefined : status,
        q: query || undefined,
        categoryId: categoryId === allValue ? undefined : categoryId,
      };
      const one = storeId && storeId !== allValue ? storeId : undefined;
      if (admin) {
        return listAllProducts({ ...filter, storeId: one });
      }
      return listStoreProducts(one ?? "", filter);
    },
    [admin, storeId, status, query, categoryId],
  );
  const { result, loading, error, reload } = usePagedList<Row>(
    admin || storeId ? load : null,
    page,
    "No se pudieron cargar los productos.",
  );

  async function changeStatus(product: ProductRecord, next: ProductStatus) {
    setActionError(null);
    setWorking((current) => new Set(current).add(product.id));
    try {
      await updateProduct(product.id, { status: next });
      reload();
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
        reload();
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

  if (!admin && stores && stores.length === 0) {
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
    status !== allValue || query !== "" || categoryId !== allValue;

  if (!admin && result !== null && result.total === 0 && !filtered) {
    return (
      <EmptyProducts
        description="¿Ya tenés tu catálogo en Excel, CSV o fotos? Importalo y revisá los productos antes de guardarlos."
        action={emptyAction}
      />
    );
  }

  const columns: Column<Row>[] = [
    {
      id: "product",
      header: "Producto",
      cell: (product) => (
        <div className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-brand-cream text-brand">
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
          <div className="min-w-0">
            <Link
              href={`/dashboard/products/${product.id}/edit`}
              className="block max-w-64 truncate font-medium text-brand-ink underline-offset-4 hover:underline"
            >
              {product.name}
            </Link>
            <span className="block text-xs text-muted-foreground">
              {product.sku ? `Código ${product.sku}` : "Sin código"}
            </span>
          </div>
        </div>
      ),
    },
    ...(admin
      ? [
          {
            id: "store",
            header: "Tienda",
            cell: (product: Row) => product.storeName,
          },
        ]
      : []),
    {
      id: "category",
      header: "Categoría",
      cell: (product) => product.categoryName ?? "—",
    },
    {
      id: "stock",
      header: "Existencia",
      className: "text-right tabular-nums",
      cell: (product) => product.stock ?? "—",
    },
    {
      id: "price",
      header: "Precio",
      className: "text-right tabular-nums",
      cell: (product) => formatProductPrice(product.price, product.currency),
    },
    {
      id: "status",
      header: "Estado",
      cell: (product) => <ProductStatusBadge status={product.status} />,
    },
    {
      id: "actions",
      header: "Acciones",
      hideHeader: true,
      className: "w-14 text-right",
      cell: (product) => (
        <ProductActions
          product={product}
          busy={working.has(product.id)}
          onStatus={(next) => void changeStatus(product, next)}
          onDelete={() => setDeleting(product)}
        />
      ),
    },
  ];

  const message = storesError ?? error ?? actionError;

  return (
    <div className="space-y-4">
      <Toolbar>
        {stores && storeId && (admin || stores.length > 1) ? (
          <StoreFilter
            stores={stores}
            value={storeId}
            withAll={admin}
            onChange={(value) => {
              setChosenStore(value);
              setPage(1);
            }}
          />
        ) : null}
        <FilterPills
          label="Estado"
          value={status}
          options={filters}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
        />
        {categories.length > 0 ? (
          <FilterSelect
            label="Categoría"
            value={categoryId}
            options={[
              { value: allValue, label: "Todas las categorías" },
              ...categories.map((category) => ({
                value: category.id,
                label: category.name,
              })),
            ]}
            onChange={(value) => {
              setCategoryId(value);
              setPage(1);
            }}
          />
        ) : null}
        <SearchField
          label="Buscar por nombre o código"
          value={search}
          onChange={setSearch}
        />
      </Toolbar>

      {message ? (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      ) : null}

      <DataTable
        label="Productos"
        columns={columns}
        rows={result?.items ?? null}
        rowKey={(product) => product.id}
        loading={loading && !message}
        empty={
          filtered
            ? "Ningún producto coincide con este filtro."
            : "Todavía no hay productos."
        }
      />

      {result ? (
        <Pagination
          page={page}
          pageSize={pageSize}
          total={result.total}
          noun={{ one: "producto", many: "productos" }}
          disabled={loading}
          onPage={setPage}
        />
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
