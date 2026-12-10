"use client";

import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  categoryErrorMessage,
  createProductCategory,
  listProductCategories,
  maxCategoryNameLength,
  type ProductCategory,
} from "@/lib/product-categories";

const none = "none";

/**
 * Picks one of a store's product categories, or none. The owner can also
 * create a category here, and it is picked at once.
 */
export function CategoryPicker({
  id,
  storeId,
  value,
  onChange,
  disabled,
  invalid,
}: {
  id: string;
  storeId: string;
  value: string | null;
  onChange: (categoryId: string | null) => void;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const [categories, setCategories] = useState<ProductCategory[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setCategories(null);
    setLoadError(false);
    listProductCategories(storeId)
      .then((items) => {
        if (active) {
          setCategories(items);
        }
      })
      .catch(() => {
        if (active) {
          setLoadError(true);
        }
      });
    return () => {
      active = false;
    };
  }, [storeId]);

  async function create() {
    const trimmed = name.trim();
    if (!trimmed) {
      setCreateError("Escribí el nombre de la categoría.");
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const created = await createProductCategory(storeId, trimmed);
      setCategories((current) => [...(current ?? []), created]);
      onChange(created.id);
      setName("");
      setAdding(false);
    } catch (caught) {
      setCreateError(
        categoryErrorMessage(caught, "No se pudo crear la categoría."),
      );
    } finally {
      setCreating(false);
    }
  }

  const nameOf = (categoryId: string | null) =>
    categoryId === null || categoryId === none
      ? "Sin categoría"
      : (categories?.find((category) => category.id === categoryId)?.name ??
        "Sin categoría");

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Select
          value={value ?? none}
          onValueChange={(next) =>
            onChange(next === none || next === null ? null : next)
          }
          disabled={disabled || categories === null}
        >
          <SelectTrigger
            id={id}
            aria-invalid={invalid ? true : undefined}
            className="h-11 w-full rounded-xl bg-brand-cream"
          >
            <SelectValue>
              {(selected: string | null) =>
                categories === null && !loadError
                  ? "Cargando…"
                  : nameOf(selected)
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={none}>Sin categoría</SelectItem>
            {(categories ?? []).map((category) => (
              <SelectItem key={category.id} value={category.id}>
                {category.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {!adding ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 shrink-0 rounded-xl bg-white"
            disabled={disabled || categories === null}
            onClick={() => setAdding(true)}
          >
            <Plus aria-hidden="true" />
            Nueva
          </Button>
        ) : null}
      </div>

      {adding ? (
        <div className="space-y-1.5 rounded-xl border border-brand-line bg-white p-3">
          <div className="flex gap-2">
            <Input
              aria-label="Nombre de la nueva categoría"
              value={name}
              autoFocus
              maxLength={maxCategoryNameLength}
              placeholder="Por ejemplo, Bebidas"
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                // Enter adds the category instead of submitting the product.
                if (event.key === "Enter") {
                  event.preventDefault();
                  void create();
                }
                if (event.key === "Escape") {
                  setAdding(false);
                  setCreateError(null);
                }
              }}
              className="h-10 rounded-lg bg-brand-cream"
              disabled={creating}
            />
            <Button
              type="button"
              className="h-10 rounded-lg"
              disabled={creating}
              onClick={() => void create()}
            >
              {creating ? "Creando…" : "Agregar"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="h-10 rounded-lg"
              disabled={creating}
              onClick={() => {
                setAdding(false);
                setCreateError(null);
              }}
            >
              Cancelar
            </Button>
          </div>
          {createError ? (
            <p className="text-sm text-destructive">{createError}</p>
          ) : null}
        </div>
      ) : null}

      {loadError ? (
        <p className="text-sm text-destructive">
          No se pudieron cargar las categorías.
        </p>
      ) : null}
    </div>
  );
}
