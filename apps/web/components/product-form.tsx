"use client";

import { ArrowLeft, ArrowRight, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useState } from "react";
import { CategoryPicker } from "@/components/category-picker";
import { ImageDropzone } from "@/components/image-dropzone";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  createProduct,
  maxProductImages,
  type ProductCurrency,
  type ProductDetail,
  type ProductInput,
  type ProductStatus,
  parseTypedNumber,
  productErrorMessage,
  productFieldErrors,
  productStatusLabels,
  updateProduct,
} from "@/lib/products";
import { cn } from "@/lib/utils";

type FieldErrors = Partial<Record<keyof ProductInput, string>>;

const statusHints: Record<ProductStatus, string> = {
  DRAFT: "Solo vos lo ves. Completalo y activalo cuando esté listo.",
  ACTIVE: "Visible para tus clientes. Necesita un precio.",
  ARCHIVED: "Oculto y fuera de venta, sin borrarlo.",
};

const currencyLabels: Record<ProductCurrency, string> = {
  NIO: "Córdobas (C$)",
  USD: "Dólares (US$)",
};

function Field({
  id,
  label,
  error,
  hint,
  className,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

function text(value: string | number | null | undefined): string {
  return value === null || value === undefined ? "" : String(value);
}

/** Moves the item at `from` to `to`, returning a new list. */
function moved<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  const [item] = next.splice(from, 1);
  if (item !== undefined) {
    next.splice(to, 0, item);
  }
  return next;
}

/**
 * The product editor, for a new product (`storeId`) or an existing one
 * (`product`). Images are uploaded as they are added; the first image is
 * the main one, shown as the product's thumbnail.
 */
export function ProductForm(
  props:
    | { mode: "create"; storeId: string; storePicker?: ReactNode }
    | { mode: "edit"; product: ProductDetail },
) {
  const router = useRouter();
  const initial = props.mode === "edit" ? props.product : null;
  const storeId = props.mode === "edit" ? props.product.storeId : props.storeId;

  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(text(initial?.description));
  const [price, setPrice] = useState(text(initial?.price));
  const [currency, setCurrency] = useState<ProductCurrency>(
    initial?.currency ?? "NIO",
  );
  const [sku, setSku] = useState(text(initial?.sku));
  const [stock, setStock] = useState(text(initial?.stock));
  const [categoryId, setCategoryId] = useState<string | null>(
    initial?.categoryId ?? null,
  );
  // Categories belong to one store: picking another store clears the choice.
  const [categoryStore, setCategoryStore] = useState(storeId);
  if (categoryStore !== storeId) {
    setCategoryStore(storeId);
    setCategoryId(null);
  }
  const [status, setStatus] = useState<ProductStatus>(
    initial?.status ?? "DRAFT",
  );
  const [images, setImages] = useState<string[]>(initial?.images ?? []);
  const [uploading, setUploading] = useState(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  /** Reads the form, or returns the problems to show. */
  function read(): { input: ProductInput } | { errors: FieldErrors } {
    const found: FieldErrors = {};
    const trimmedName = name.trim();
    if (!trimmedName) {
      found.name = "Escribí el nombre del producto.";
    } else if (trimmedName.length > 200) {
      found.name = "El nombre puede tener hasta 200 caracteres.";
    }
    if (description.trim().length > 5000) {
      found.description = "La descripción puede tener hasta 5.000 caracteres.";
    }

    const parsedPrice = parseTypedNumber(price);
    if (
      parsedPrice === "invalid" ||
      (parsedPrice !== null && parsedPrice < 0)
    ) {
      found.price = "Escribí un precio válido, por ejemplo 180 o 1,250.50.";
    } else if (
      parsedPrice !== null &&
      Math.abs(parsedPrice * 100 - Math.round(parsedPrice * 100)) > 1e-6
    ) {
      found.price = "El precio puede tener hasta dos decimales.";
    } else if (status === "ACTIVE" && parsedPrice === null) {
      found.price = "Un producto activo necesita un precio.";
    }

    const parsedStock = parseTypedNumber(stock);
    if (
      parsedStock === "invalid" ||
      (parsedStock !== null &&
        (!Number.isInteger(parsedStock) || parsedStock < 0))
    ) {
      found.stock = "La existencia es un número entero, 0 o más.";
    }

    if (sku.trim().length > 100) {
      found.sku = "El código puede tener hasta 100 caracteres.";
    }

    if (Object.keys(found).length > 0) {
      return { errors: found };
    }
    const priceValue = parsedPrice as number | null;
    return {
      input: {
        name: trimmedName,
        description: description.trim() || null,
        price: priceValue,
        // A currency only means something next to a price.
        currency: priceValue === null ? null : currency,
        sku: sku.trim() || null,
        stock: parsedStock as number | null,
        categoryId,
        status,
        images,
      },
    };
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || uploading) {
      return;
    }
    const result = read();
    if ("errors" in result) {
      setErrors(result.errors);
      setFormError("Revisá los campos marcados.");
      return;
    }

    setErrors({});
    setFormError(null);
    setPending(true);
    try {
      if (props.mode === "create") {
        await createProduct(props.storeId, result.input);
      } else {
        await updateProduct(props.product.id, result.input);
      }
      router.push("/dashboard/products");
      router.refresh();
    } catch (caught) {
      setErrors(productFieldErrors(caught));
      setFormError(
        productErrorMessage(caught, "No se pudo guardar el producto."),
      );
      setPending(false);
    }
  }

  const busy = pending || uploading;
  const canAddImages = images.length < maxProductImages;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      {props.mode === "create" ? props.storePicker : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <section className="space-y-4 rounded-3xl border border-brand-line bg-white px-5 py-6 shadow-[0_10px_30px_rgba(38,58,53,0.06)] sm:px-7">
          <h2 className="font-serif text-2xl">Datos del producto</h2>

          <Field id="product-name" label="Nombre" error={errors.name}>
            <Input
              id="product-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={200}
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? "product-name-error" : undefined}
              className="h-11 rounded-xl bg-brand-cream"
              disabled={pending}
              required
            />
          </Field>

          <Field
            id="product-description"
            label="Descripción (opcional)"
            error={errors.description}
          >
            <Textarea
              id="product-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={5000}
              rows={5}
              aria-invalid={errors.description ? true : undefined}
              className="rounded-xl bg-brand-cream"
              disabled={pending}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="product-price"
              label="Precio"
              error={errors.price}
              hint="Dejalo vacío si todavía no lo sabés."
            >
              <Input
                id="product-price"
                inputMode="decimal"
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                placeholder="0.00"
                aria-invalid={errors.price ? true : undefined}
                aria-describedby={
                  errors.price ? "product-price-error" : undefined
                }
                className="h-11 rounded-xl bg-brand-cream"
                disabled={pending}
              />
            </Field>
            <Field id="product-currency" label="Moneda" error={errors.currency}>
              <Select
                value={currency}
                onValueChange={(value) => {
                  if (value === "NIO" || value === "USD") {
                    setCurrency(value);
                  }
                }}
                disabled={pending}
              >
                <SelectTrigger
                  id="product-currency"
                  className="h-11 w-full rounded-xl bg-brand-cream"
                >
                  <SelectValue>
                    {(value: ProductCurrency) => currencyLabels[value]}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NIO">{currencyLabels.NIO}</SelectItem>
                  <SelectItem value="USD">{currencyLabels.USD}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field
              id="product-sku"
              label="Código o SKU (opcional)"
              error={errors.sku}
            >
              <Input
                id="product-sku"
                value={sku}
                onChange={(event) => setSku(event.target.value)}
                maxLength={100}
                aria-invalid={errors.sku ? true : undefined}
                aria-describedby={errors.sku ? "product-sku-error" : undefined}
                className="h-11 rounded-xl bg-brand-cream"
                disabled={pending}
              />
            </Field>
            <Field
              id="product-stock"
              label="Existencia (opcional)"
              error={errors.stock}
              hint="Dejalo vacío si no llevás la cuenta."
            >
              <Input
                id="product-stock"
                inputMode="numeric"
                value={stock}
                onChange={(event) => setStock(event.target.value)}
                aria-invalid={errors.stock ? true : undefined}
                className="h-11 rounded-xl bg-brand-cream"
                disabled={pending}
              />
            </Field>
          </div>

          <Field
            id="product-category"
            label="Categoría (opcional)"
            error={errors.categoryId}
            hint="Agrupa tus productos, por ejemplo Bebidas o Postres."
          >
            <CategoryPicker
              // A new store in the create form starts with no category.
              key={storeId}
              id="product-category"
              storeId={storeId}
              value={categoryId}
              onChange={setCategoryId}
              disabled={pending}
              invalid={Boolean(errors.categoryId)}
            />
          </Field>

          <Field
            id="product-status"
            label="Estado"
            error={errors.status}
            hint={statusHints[status]}
          >
            <Select
              value={status}
              onValueChange={(value) => {
                if (
                  value === "DRAFT" ||
                  value === "ACTIVE" ||
                  value === "ARCHIVED"
                ) {
                  setStatus(value);
                }
              }}
              disabled={pending}
            >
              <SelectTrigger
                id="product-status"
                className="h-11 w-full rounded-xl bg-brand-cream sm:w-64"
              >
                <SelectValue>
                  {(value: ProductStatus) => productStatusLabels[value]}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {(["DRAFT", "ACTIVE", "ARCHIVED"] as const).map((value) => (
                  <SelectItem key={value} value={value}>
                    {productStatusLabels[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </section>

        <section className="space-y-4 rounded-3xl border border-brand-line bg-white px-5 py-6 shadow-[0_10px_30px_rgba(38,58,53,0.06)] sm:px-7">
          <div className="space-y-1">
            <h2 className="font-serif text-2xl">Imágenes</h2>
            <p className="text-sm text-muted-foreground">
              Hasta {maxProductImages}. La principal se muestra como miniatura
              del producto.
            </p>
          </div>

          {images.length > 0 ? (
            <ul className="grid grid-cols-2 gap-3">
              {images.map((url, index) => (
                <li
                  key={url}
                  className={cn(
                    "overflow-hidden rounded-2xl border bg-brand-cream",
                    index === 0
                      ? "border-brand ring-2 ring-brand/20"
                      : "border-brand-line",
                  )}
                >
                  <div className="relative aspect-square">
                    {/* biome-ignore lint/performance/noImgElement: images come from the storage host */}
                    <img
                      src={url}
                      alt={`Imagen ${index + 1} de ${name || "el producto"}`}
                      className="size-full object-cover"
                    />
                    {index === 0 ? (
                      <Badge className="absolute top-2 left-2 bg-brand text-white">
                        <Star aria-hidden="true" className="fill-current" />
                        Principal
                      </Badge>
                    ) : null}
                  </div>
                  <div className="flex items-center justify-between gap-1 p-1.5">
                    {index === 0 ? (
                      <span className="px-1.5 text-xs text-muted-foreground">
                        Miniatura
                      </span>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 px-2 text-xs"
                        disabled={pending}
                        onClick={() => setImages(moved(images, index, 0))}
                      >
                        <Star aria-hidden="true" />
                        Principal
                      </Button>
                    )}
                    <span className="flex">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Mover a la izquierda"
                        disabled={pending || index === 0}
                        onClick={() =>
                          setImages(moved(images, index, index - 1))
                        }
                      >
                        <ArrowLeft aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Mover a la derecha"
                        disabled={pending || index === images.length - 1}
                        onClick={() =>
                          setImages(moved(images, index, index + 1))
                        }
                      >
                        <ArrowRight aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Quitar imagen"
                        className="text-destructive hover:text-destructive"
                        disabled={pending}
                        onClick={() =>
                          setImages(images.filter((_, at) => at !== index))
                        }
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}

          {canAddImages ? (
            <ImageDropzone
              label=""
              kind="product"
              value={null}
              multiple
              maxFiles={maxProductImages - images.length}
              onChange={(url) => {
                if (url) {
                  setImages((current) =>
                    current.includes(url) || current.length >= maxProductImages
                      ? current
                      : [...current, url],
                  );
                }
              }}
              onPendingChange={setUploading}
              disabled={pending}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              Llegaste al máximo de {maxProductImages} imágenes. Quitá una para
              agregar otra.
            </p>
          )}
          {errors.images ? (
            <p className="text-sm text-destructive">{errors.images}</p>
          ) : null}
        </section>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3">
        {formError ? (
          <p role="alert" className="mr-auto text-sm text-destructive">
            {formError}
          </p>
        ) : null}
        <Link
          href="/dashboard/products"
          className={cn(
            buttonVariants({ variant: "outline" }),
            "h-11 rounded-full bg-white px-5",
          )}
        >
          Cancelar
        </Link>
        <Button
          type="submit"
          className="h-11 rounded-full px-6"
          disabled={busy}
        >
          {pending
            ? "Guardando…"
            : uploading
              ? "Subiendo imágenes…"
              : props.mode === "create"
                ? "Crear producto"
                : "Guardar cambios"}
        </Button>
      </div>
    </form>
  );
}
