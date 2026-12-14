"use client";

import {
  ArrowDown,
  ArrowUp,
  Check,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";
import { DataTable } from "@/components/dashboard/data-table";
import {
  StoreFilter,
  useStoreOptions,
} from "@/components/dashboard/store-filter";
import { EmptyProducts } from "@/components/empty-products";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  categoryErrorMessage,
  createProductCategory,
  deleteProductCategory,
  listProductCategories,
  maxCategoryNameLength,
  type ProductCategory,
  renameProductCategory,
  reorderProductCategories,
} from "@/lib/product-categories";
import { isAdminRole } from "@/lib/roles";
import { useSessionStore } from "@/lib/session";
import { cn } from "@/lib/utils";

function productCount(count: number): string {
  return count === 1
    ? "1 producto"
    : `${count.toLocaleString("es-NI")} productos`;
}

/** A category's name, renamed in place, and its delete button. */
function CategoryName({
  category,
  onRenamed,
  onDelete,
}: {
  category: ProductCategory;
  onRenamed: (category: ProductCategory) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Escribí un nombre.");
      return;
    }
    if (trimmed === category.name) {
      setEditing(false);
      return;
    }
    setPending(true);
    setError(null);
    try {
      onRenamed(await renameProductCategory(category.id, trimmed));
      setEditing(false);
    } catch (caught) {
      setError(categoryErrorMessage(caught, "No se pudo cambiar el nombre."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        {editing ? (
          <Input
            aria-label={`Nuevo nombre de ${category.name}`}
            value={name}
            autoFocus
            maxLength={maxCategoryNameLength}
            disabled={pending}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                void save();
              }
              if (event.key === "Escape") {
                setName(category.name);
                setEditing(false);
                setError(null);
              }
            }}
            className="h-10 flex-1 rounded-lg bg-brand-cream"
          />
        ) : (
          <span className="min-w-0 flex-1 truncate font-medium text-brand-ink">
            {category.name}
          </span>
        )}
        {editing ? (
          <>
            <Button
              type="button"
              size="icon"
              aria-label="Guardar nombre"
              disabled={pending}
              onClick={() => void save()}
            >
              <Check aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label="Cancelar"
              disabled={pending}
              onClick={() => {
                setName(category.name);
                setEditing(false);
                setError(null);
              }}
            >
              <X aria-hidden="true" />
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={`Cambiar el nombre de ${category.name}`}
              onClick={() => setEditing(true)}
            >
              <Pencil aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={`Eliminar ${category.name}`}
              className="text-destructive hover:text-destructive"
              onClick={onDelete}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </>
        )}
      </div>
      {editing ? null : (
        <p className="text-xs text-muted-foreground sm:hidden">
          {productCount(category.productCount)}
        </p>
      )}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}

/**
 * A store's product categories: create, rename, reorder and delete them.
 * The order is the one buyers see on the store page. Imports also create
 * categories, which show up last. An owner sees their store; an admin
 * picks one.
 */
export function ProductCategoriesManager() {
  const user = useSessionStore((state) => state.user);
  const admin = user ? isAdminRole(user.role) : false;
  const { stores, error: storesError } = useStoreOptions(admin);
  const [storeId, setStoreId] = useState<string | null>(null);
  const [categories, setCategories] = useState<ProductCategory[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ProductCategory | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    if (stores && !storeId) {
      setStoreId(stores[0]?.id ?? null);
    }
  }, [storeId, stores]);

  useEffect(() => {
    if (storesError) {
      setError(storesError);
    }
  }, [storesError]);

  useEffect(() => {
    if (!storeId) {
      return;
    }
    let active = true;
    setCategories(null);
    listProductCategories(storeId)
      .then((items) => {
        if (active) {
          setCategories(items);
        }
      })
      .catch(() => {
        if (active) {
          setError("No se pudieron cargar las categorías.");
        }
      });
    return () => {
      active = false;
    };
  }, [storeId]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!storeId || !trimmed) {
      setCreateError("Escribí el nombre de la categoría.");
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const created = await createProductCategory(storeId, trimmed);
      setCategories((current) => [...(current ?? []), created]);
      setName("");
    } catch (caught) {
      setCreateError(
        categoryErrorMessage(caught, "No se pudo crear la categoría."),
      );
    } finally {
      setCreating(false);
    }
  }

  /** Moves a category one place up or down and saves the whole order. */
  async function move(index: number, step: -1 | 1) {
    if (!storeId || !categories || moving) {
      return;
    }
    const target = index + step;
    if (target < 0 || target >= categories.length) {
      return;
    }
    const before = categories;
    const next = [...categories];
    const [moved] = next.splice(index, 1);
    if (!moved) {
      return;
    }
    next.splice(target, 0, moved);
    setCategories(next);
    setMoving(true);
    setError(null);
    try {
      setCategories(
        await reorderProductCategories(
          storeId,
          next.map((category) => category.id),
        ),
      );
    } catch (caught) {
      setCategories(before);
      setError(categoryErrorMessage(caught, "No se pudo guardar el orden."));
    } finally {
      setMoving(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) {
      return;
    }
    setDeletePending(true);
    try {
      await deleteProductCategory(deleting.id);
      setCategories((current) =>
        (current ?? []).filter((category) => category.id !== deleting.id),
      );
      setDeleting(null);
    } catch {
      setError("No se pudo eliminar la categoría.");
      setDeleting(null);
    } finally {
      setDeletePending(false);
    }
  }

  if (stores && stores.length === 0 && admin) {
    return (
      <p className="text-sm text-muted-foreground">Todavía no hay tiendas.</p>
    );
  }

  if (stores && stores.length === 0) {
    return (
      <EmptyProducts
        description="Primero creá tu tienda; después podés organizar tus productos en categorías."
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

  return (
    <div className="space-y-4">
      {stores && (admin || stores.length > 1) && storeId ? (
        <StoreFilter stores={stores} value={storeId} onChange={setStoreId} />
      ) : null}

      <form onSubmit={create} className="max-w-xl space-y-1.5">
        <div className="flex gap-2">
          <Input
            aria-label="Nombre de la nueva categoría"
            value={name}
            maxLength={maxCategoryNameLength}
            placeholder="Nueva categoría, por ejemplo Bebidas"
            disabled={creating || !storeId}
            onChange={(event) => setName(event.target.value)}
            className="h-11 rounded-full bg-white px-4"
          />
          <Button
            type="submit"
            className="h-11 rounded-full px-5"
            disabled={creating || !storeId}
          >
            <Plus aria-hidden="true" />
            {creating ? "Creando…" : "Agregar"}
          </Button>
        </div>
        {createError ? (
          <p className="text-sm text-destructive">{createError}</p>
        ) : null}
      </form>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <DataTable
        label="Categorías"
        columns={[
          {
            id: "order",
            header: "Orden",
            className: "w-20",
            cell: (category: ProductCategory) => {
              const index = (categories ?? []).findIndex(
                (item) => item.id === category.id,
              );
              const last = (categories?.length ?? 0) - 1;
              return (
                <div className="flex gap-0.5">
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Subir ${category.name}`}
                    disabled={moving || index <= 0}
                    onClick={() => void move(index, -1)}
                  >
                    <ArrowUp aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Bajar ${category.name}`}
                    disabled={moving || index === last}
                    onClick={() => void move(index, 1)}
                  >
                    <ArrowDown aria-hidden="true" />
                  </Button>
                </div>
              );
            },
          },
          {
            id: "name",
            header: "Categoría",
            cell: (category: ProductCategory) => (
              <CategoryName
                key={category.id}
                category={category}
                onRenamed={(renamed) =>
                  setCategories((current) =>
                    (current ?? []).map((item) =>
                      item.id === renamed.id ? renamed : item,
                    ),
                  )
                }
                onDelete={() => setDeleting(category)}
              />
            ),
          },
          {
            id: "count",
            header: "Productos",
            className: "hidden w-24 text-right tabular-nums sm:table-cell",
            cell: (category: ProductCategory) =>
              category.productCount.toLocaleString("es-NI"),
          },
        ]}
        rows={categories}
        rowKey={(category) => category.id}
        loading={categories === null && !error}
        empty="Todavía no tenés categorías. Creá una aquí, o importá tu catálogo y las tomamos de sus secciones."
      />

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
            <DialogTitle>¿Eliminar esta categoría?</DialogTitle>
            <DialogDescription>
              {deleting
                ? deleting.productCount > 0
                  ? `"${deleting.name}" tiene ${productCount(deleting.productCount)}. Los productos se mantienen, sin categoría.`
                  : `"${deleting.name}" no tiene productos.`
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
