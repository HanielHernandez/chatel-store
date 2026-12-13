"use client";

import {
  Archive,
  ChevronDown,
  Eye,
  EyeOff,
  LoaderCircle,
  MoreVertical,
  Package,
  Pencil,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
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

type BulkAction = "ACTIVE" | "DRAFT" | "DELETE" | "CATEGORY";

/**
 * "1 producto se eliminó", "3 productos se eliminaron". For a category,
 * `category` is its name, or null for none.
 */
function bulkSentence(
  count: number,
  action: BulkAction,
  ok: boolean,
  category: string | null = null,
): string {
  const one = count === 1;
  const moved = category === null ? "sin categoría" : `en “${category}”`;
  const verbs: Record<BulkAction, [string, string, string, string]> = {
    CATEGORY: [
      `quedó ${moved}`,
      `quedaron ${moved}`,
      "no se pudo cambiar de categoría",
      "no se pudieron cambiar de categoría",
    ],
    ACTIVE: [
      "pasó a visible",
      "pasaron a visibles",
      "no se pudo activar",
      "no se pudieron activar",
    ],
    DRAFT: [
      "pasó a borrador",
      "pasaron a borrador",
      "no se pudo pasar a borrador",
      "no se pudieron pasar a borrador",
    ],
    DELETE: [
      "se eliminó",
      "se eliminaron",
      "no se pudo eliminar",
      "no se pudieron eliminar",
    ],
  };
  const [doneOne, doneMany, failedOne, failedMany] = verbs[action];
  const verb = ok ? (one ? doneOne : doneMany) : one ? failedOne : failedMany;
  return `${productCount(count)} ${verb}`;
}

/** How many requests a bulk action sends at once. */
const bulkConcurrency = 4;

/** Runs `task` on every item, a few at a time; returns the ones that failed. */
async function runInBatches<T>(
  items: T[],
  task: (item: T) => Promise<unknown>,
): Promise<{ item: T; error: unknown }[]> {
  const failed: { item: T; error: unknown }[] = [];
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const item = items[next] as T;
      next += 1;
      try {
        await task(item);
      } catch (error) {
        failed.push({ item, error });
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(bulkConcurrency, items.length) }, worker),
  );
  return failed;
}

function productCount(count: number): string {
  return count === 1 ? "1 producto" : `${count} productos`;
}

/** A checkbox in the brand's color, for selecting rows. */
function SelectBox({
  label,
  checked,
  indeterminate = false,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={checked}
      disabled={disabled}
      ref={(element) => {
        if (element) {
          element.indeterminate = indeterminate;
        }
      }}
      onChange={(event) => onChange(event.target.checked)}
      className="size-4 cursor-pointer rounded accent-brand disabled:cursor-not-allowed"
    />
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
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkPending, setBulkPending] = useState<BulkAction | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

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

  // A selection only covers the rows on screen: a new page or filter clears it.
  const rows = result?.items ?? null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the rows change.
  useEffect(() => {
    setSelected(new Set());
  }, [rows]);

  const selectedRows = useMemo(
    () => (rows ?? []).filter((row) => selected.has(row.id)),
    [rows, selected],
  );
  const allSelected =
    rows !== null && rows.length > 0 && selectedRows.length === rows.length;

  function toggleRow(id: string, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }

  function toggleAll(checked: boolean) {
    setSelected(
      checked && rows ? new Set(rows.map((row) => row.id)) : new Set(),
    );
  }

  /** For CATEGORY, `categoryId` is the category to assign, or null for none. */
  async function runBulk(action: BulkAction, categoryId: string | null = null) {
    // Rows already in that status or category need no request.
    const targets = selectedRows.filter((product) =>
      action === "DELETE"
        ? true
        : action === "CATEGORY"
          ? product.categoryId !== categoryId
          : product.status !== action,
    );
    const categoryName =
      categories.find((category) => category.id === categoryId)?.name ?? null;
    setActionError(null);
    setNotice(null);
    setBulkPending(action);
    const failed = await runInBatches(targets, (product) =>
      action === "DELETE"
        ? deleteProduct(product.id)
        : action === "CATEGORY"
          ? updateProduct(product.id, { categoryId })
          : updateProduct(product.id, { status: action }),
    );
    setBulkPending(null);
    setBulkDeleteOpen(false);

    const done = targets.length - failed.length;
    if (done > 0 || targets.length === 0) {
      setNotice(
        targets.length === 0
          ? action === "CATEGORY"
            ? "Los productos seleccionados ya estaban en esa categoría."
            : "Los productos seleccionados ya estaban en ese estado."
          : `${bulkSentence(done, action, true, categoryName)}.`,
      );
    }
    if (failed.length > 0) {
      const withoutPrice =
        action === "ACTIVE"
          ? failed.filter(({ item }) => item.price === null).length
          : 0;
      const first = failed[0];
      setActionError(
        withoutPrice === failed.length
          ? `${bulkSentence(failed.length, action, false)} porque ${failed.length === 1 ? "no tiene precio. Editalo" : "no tienen precio. Editalos"} y agregá el precio.`
          : `${bulkSentence(failed.length, action, false)}. ${productErrorMessage(first?.error, "")}`.trim(),
      );
      // Keep the ones that failed selected, to try again.
      setSelected(new Set(failed.map(({ item }) => item.id)));
    }

    // Deleting every row of a page that isn't the first: go back one.
    if (
      action === "DELETE" &&
      done > 0 &&
      rows !== null &&
      done === rows.length &&
      page > 1
    ) {
      setPage((current) => current - 1);
    } else if (done > 0) {
      reload();
    }
  }

  async function changeStatus(product: ProductRecord, next: ProductStatus) {
    setActionError(null);
    setNotice(null);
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
    setNotice(null);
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
      id: "select",
      header: "Seleccionar",
      className: "w-10 pr-0",
      headerContent: (
        <SelectBox
          label="Seleccionar todos los productos de esta página"
          checked={allSelected}
          indeterminate={selectedRows.length > 0 && !allSelected}
          disabled={!rows || rows.length === 0 || bulkPending !== null}
          onChange={toggleAll}
        />
      ),
      cell: (product) => (
        <SelectBox
          label={`Seleccionar ${product.name}`}
          checked={selected.has(product.id)}
          disabled={bulkPending !== null}
          onChange={(checked) => toggleRow(product.id, checked)}
        />
      ),
    },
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
      {notice ? (
        <p role="status" className="text-sm text-emerald-800">
          {notice}
        </p>
      ) : null}

      {selectedRows.length > 0 ? (
        <div
          role="toolbar"
          aria-label="Acciones para los productos seleccionados"
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-brand-line bg-brand-cream px-4 py-3"
        >
          <span className="mr-auto text-sm font-medium text-brand-ink">
            {selectedRows.length === 1
              ? "1 producto seleccionado"
              : `${selectedRows.length} productos seleccionados`}
          </span>
          <Button
            type="button"
            variant="outline"
            className="h-9 rounded-full bg-white"
            disabled={bulkPending !== null}
            onClick={() => void runBulk("ACTIVE")}
          >
            {bulkPending === "ACTIVE" ? (
              <LoaderCircle aria-hidden="true" className="animate-spin" />
            ) : (
              <Eye aria-hidden="true" />
            )}
            Pasar a visible
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-9 rounded-full bg-white"
            disabled={bulkPending !== null}
            onClick={() => void runBulk("DRAFT")}
          >
            {bulkPending === "DRAFT" ? (
              <LoaderCircle aria-hidden="true" className="animate-spin" />
            ) : (
              <EyeOff aria-hidden="true" />
            )}
            Pasar a borrador
          </Button>
          {categories.length > 0 ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                disabled={bulkPending !== null}
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "h-9 rounded-full bg-white",
                )}
              >
                {bulkPending === "CATEGORY" ? (
                  <LoaderCircle aria-hidden="true" className="animate-spin" />
                ) : (
                  <Tag aria-hidden="true" />
                )}
                Asignar categoría
                <ChevronDown aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="max-h-80 w-56 overflow-y-auto"
              >
                {categories.map((category) => (
                  <DropdownMenuItem
                    key={category.id}
                    onClick={() => void runBulk("CATEGORY", category.id)}
                  >
                    <Tag />
                    <span className="truncate">{category.name}</span>
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => void runBulk("CATEGORY", null)}
                >
                  <X />
                  Quitar categoría
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          <Button
            type="button"
            variant="destructive"
            className="h-9 rounded-full"
            disabled={bulkPending !== null}
            onClick={() => setBulkDeleteOpen(true)}
          >
            <Trash2 aria-hidden="true" />
            Eliminar
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="rounded-full"
            aria-label="Quitar selección"
            disabled={bulkPending !== null}
            onClick={() => setSelected(new Set())}
          >
            <X aria-hidden="true" />
          </Button>
        </div>
      ) : null}

      <DataTable
        label="Productos"
        columns={columns}
        rows={rows}
        rowKey={(product) => product.id}
        rowClassName={(product) =>
          selected.has(product.id) ? "bg-brand-cream/60" : undefined
        }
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
        open={bulkDeleteOpen}
        onOpenChange={(open) => {
          if (!open && bulkPending === null) {
            setBulkDeleteOpen(false);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {selectedRows.length === 1
                ? "¿Eliminar 1 producto?"
                : `¿Eliminar ${selectedRows.length} productos?`}
            </DialogTitle>
            <DialogDescription>
              Dejan de aparecer en tu catálogo y en tu tienda. Esta acción no se
              puede deshacer. Si solo querés ocultarlos, pasalos a borrador.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              disabled={bulkPending !== null}
              onClick={() => setBulkDeleteOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="rounded-full"
              disabled={bulkPending !== null}
              onClick={() => void runBulk("DELETE")}
            >
              {bulkPending === "DELETE" ? "Eliminando…" : "Eliminar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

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
