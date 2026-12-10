"use client";

import { Check, Pencil, Plus, Tags, Trash2, X } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { listMyStores, type StoreRecord } from "@/lib/catalog";
import {
  categoryErrorMessage,
  createProductCategory,
  deleteProductCategory,
  listProductCategories,
  maxCategoryNameLength,
  type ProductCategory,
  renameProductCategory,
} from "@/lib/product-categories";
import { cn } from "@/lib/utils";

function productCount(count: number): string {
  return count === 1
    ? "1 producto"
    : `${count.toLocaleString("es-NI")} productos`;
}

/** One category row: its name and count, renamed in place or deleted. */
function CategoryRow({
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
    <li className="space-y-1 px-4 py-3">
      <div className="flex items-center gap-3">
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
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium text-brand-ink">
              {category.name}
            </span>
            <span className="text-sm text-muted-foreground">
              {productCount(category.productCount)}
            </span>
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
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </li>
  );
}

/**
 * The owner's product categories: create, rename and delete them. Imports
 * also create categories, which show up here.
 */
export function ProductCategoriesManager() {
  const [stores, setStores] = useState<StoreRecord[] | null>(null);
  const [storeId, setStoreId] = useState<string | null>(null);
  const [categories, setCategories] = useState<ProductCategory[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ProductCategory | null>(null);
  const [deletePending, setDeletePending] = useState(false);

  useEffect(() => {
    let active = true;
    listMyStores()
      .then((items) => {
        if (active) {
          setStores(items);
          setStoreId(items[0]?.id ?? null);
        }
      })
      .catch(() => {
        if (active) {
          setError("No se pudo cargar tu tienda.");
        }
      });
    return () => {
      active = false;
    };
  }, []);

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
    <div className="max-w-2xl space-y-4">
      {stores && stores.length > 1 ? (
        <Select
          value={storeId}
          onValueChange={(value) => {
            if (value) {
              setStoreId(value);
            }
          }}
        >
          <SelectTrigger
            aria-label="Tienda"
            className="h-10 w-full rounded-full bg-white sm:w-64"
          >
            <SelectValue>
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

      <form onSubmit={create} className="space-y-1.5">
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

      {categories === null ? (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      ) : categories.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-brand-line bg-white px-4 py-10 text-center text-sm text-muted-foreground">
          <Tags aria-hidden="true" className="size-6 text-brand" />
          Todavía no tenés categorías. Creá una aquí, o importá tu catálogo y
          las tomamos de sus secciones.
        </div>
      ) : (
        <ul className="divide-y divide-brand-line rounded-2xl border border-brand-line bg-white">
          {categories.map((category) => (
            <CategoryRow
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
          ))}
        </ul>
      )}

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
