"use client";

import { ArrowLeft, ArrowRight, Plus, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useState } from "react";
import { CategoryPicker } from "@/components/category-picker";
import { ImageDropzone } from "@/components/image-dropzone";
import { listLimit, useStoreUsage } from "@/components/plan-usage";
import {
  type AppliedSuggestion,
  ProductPhotoAssistant,
} from "@/components/product-photo-assistant";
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
import { createProductCategory } from "@/lib/product-categories";
import {
  createProduct,
  maxProductImages,
  maxProductVariants,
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
import { uploadStoreImage } from "@/lib/uploads";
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

/** A variant row as typed: numbers stay text until the form is saved. */
type VariantRow = {
  /** The saved variant's id; null for a new row. */
  id: string | null;
  /** Keeps React rows stable while names change. */
  key: string;
  name: string;
  price: string;
  stock: string;
};

type VariantErrors = Record<
  string,
  Partial<Record<"name" | "price" | "stock", string>>
>;

let nextVariantKey = 0;

function newVariantRow(): VariantRow {
  nextVariantKey += 1;
  return {
    id: null,
    key: `new-${nextVariantKey}`,
    name: "",
    price: "",
    stock: "",
  };
}

/** A typed price: null when empty, or the problem to show. */
function readPrice(value: string): number | null | { error: string } {
  const parsed = parseTypedNumber(value);
  if (parsed === "invalid" || (parsed !== null && parsed < 0)) {
    return { error: "Escribí un precio válido, por ejemplo 180 o 1,250.50." };
  }
  if (
    parsed !== null &&
    Math.abs(parsed * 100 - Math.round(parsed * 100)) > 1e-6
  ) {
    return { error: "El precio puede tener hasta dos decimales." };
  }
  return parsed;
}

/** A typed stock count: null when empty, or the problem to show. */
function readStock(value: string): number | null | { error: string } {
  const parsed = parseTypedNumber(value);
  if (
    parsed === "invalid" ||
    (parsed !== null && (!Number.isInteger(parsed) || parsed < 0))
  ) {
    return { error: "La existencia es un número entero, 0 o más." };
  }
  return parsed;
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
  // Bumped when a category is created elsewhere, so the picker reloads.
  const [categoriesVersion, setCategoriesVersion] = useState(0);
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
  const [variants, setVariants] = useState<VariantRow[]>(
    (initial?.variants ?? []).map((variant) => ({
      id: variant.id,
      key: variant.id,
      name: variant.name,
      price: text(variant.price),
      stock: text(variant.stock),
    })),
  );
  const [variantErrors, setVariantErrors] = useState<VariantErrors>({});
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

    const parsedPrice = readPrice(price);
    if (typeof parsedPrice === "object" && parsedPrice !== null) {
      found.price = parsedPrice.error;
    } else if (status === "ACTIVE" && parsedPrice === null) {
      found.price = "Un producto activo necesita un precio.";
    }

    // With variants, each one keeps its own stock.
    const parsedStock = variants.length > 0 ? null : readStock(stock);
    if (typeof parsedStock === "object" && parsedStock !== null) {
      found.stock = parsedStock.error;
    }

    const foundVariants: VariantErrors = {};
    const seenNames = new Set<string>();
    const variantInputs = variants.map((row) => {
      const rowErrors: VariantErrors[string] = {};
      const variantName = row.name.trim();
      const lowered = variantName.toLocaleLowerCase("es");
      if (!variantName) {
        rowErrors.name = "Escribí el nombre de la variante.";
      } else if (variantName.length > 100) {
        rowErrors.name = "Hasta 100 caracteres.";
      } else if (seenNames.has(lowered)) {
        rowErrors.name = "Ya hay una variante con este nombre.";
      }
      seenNames.add(lowered);
      const variantPrice = readPrice(row.price);
      if (typeof variantPrice === "object" && variantPrice !== null) {
        rowErrors.price = variantPrice.error;
      }
      const variantStock = readStock(row.stock);
      if (typeof variantStock === "object" && variantStock !== null) {
        rowErrors.stock = variantStock.error;
      }
      if (Object.keys(rowErrors).length > 0) {
        foundVariants[row.key] = rowErrors;
      }
      return {
        ...(row.id ? { id: row.id } : {}),
        name: variantName,
        price: variantPrice as number | null,
        stock: variantStock as number | null,
      };
    });
    setVariantErrors(foundVariants);
    if (Object.keys(foundVariants).length > 0) {
      found.variants = "Revisá las variantes marcadas.";
    }

    if (sku.trim().length > 100) {
      found.sku = "El código puede tener hasta 100 caracteres.";
    }

    if (Object.keys(found).length > 0) {
      return { errors: found };
    }
    const priceValue = parsedPrice as number | null;
    const stockValue = parsedStock as number | null;
    return {
      input: {
        name: trimmedName,
        description: description.trim() || null,
        price: priceValue,
        // A currency only means something next to a price.
        currency: priceValue === null ? null : currency,
        sku: sku.trim() || null,
        stock: stockValue,
        categoryId,
        status,
        images,
        variants: variantInputs,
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

  const { usage } = useStoreUsage(storeId);
  const limits = usage?.plan.limits;
  const maxImages = listLimit(
    maxProductImages,
    limits?.maxImagesPerProduct,
    initial?.images.length ?? 0,
  );
  const maxVariants = listLimit(
    maxProductVariants,
    limits?.maxVariantsPerProduct,
    initial?.variants.length ?? 0,
  );
  // A new product past the plan: the API would refuse it.
  const productsFull =
    props.mode === "create" &&
    !!usage &&
    limits?.maxProducts !== null &&
    limits?.maxProducts !== undefined &&
    usage.usage.products >= limits.maxProducts;

  const busy = pending || uploading;
  const canAddImages = images.length < maxImages;

  /** Puts what the owner took from the photo suggestion into the form. */
  async function applySuggestion(applied: AppliedSuggestion) {
    const { suggestion, file, usePrice, variantNames } = applied;
    setFormError(null);
    setName(suggestion.name);
    if (suggestion.description) {
      setDescription(suggestion.description);
    }
    if (usePrice && suggestion.suggestedPrice !== null) {
      setPrice(String(suggestion.suggestedPrice));
      setCurrency(suggestion.currency);
    }
    if (variantNames.length > 0) {
      setVariants((current) => {
        const known = new Set(
          current.map((row) => row.name.trim().toLocaleLowerCase("es")),
        );
        const added = variantNames
          .filter((value) => !known.has(value.toLocaleLowerCase("es")))
          .map((value) => ({ ...newVariantRow(), name: value }));
        return [...current, ...added].slice(0, maxVariants);
      });
    }

    const problems: string[] = [];
    if (suggestion.category) {
      try {
        let id = suggestion.category.id;
        if (!id) {
          id = (await createProductCategory(storeId, suggestion.category.name))
            .id;
          setCategoriesVersion((version) => version + 1);
        }
        setCategoryId(id);
      } catch {
        problems.push("No se pudo crear la categoría");
      }
    }
    if (images.length < maxImages) {
      try {
        const uploaded = await uploadStoreImage("product", file, storeId);
        setImages((current) =>
          current.includes(uploaded.url) || current.length >= maxImages
            ? current
            : [...current, uploaded.url],
        );
      } catch {
        problems.push("No se pudo guardar la foto");
      }
    }
    if (problems.length > 0) {
      setFormError(`${problems.join(". ")}. Podés agregarlo a mano.`);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      {props.mode === "create" ? props.storePicker : null}

      {productsFull && usage ? (
        <p
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          Tu plan {usage.plan.name} permite hasta {limits?.maxProducts}{" "}
          productos y ya los tenés. Eliminá productos que ya no vendés para
          agregar uno nuevo.
        </p>
      ) : null}

      {props.mode === "create" && !productsFull ? (
        <ProductPhotoAssistant
          storeId={storeId}
          maxVariants={Math.max(0, maxVariants - variants.length)}
          disabled={pending}
          onApply={applySuggestion}
        />
      ) : null}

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
              hint={
                variants.length > 0
                  ? "Con variantes, cada una lleva su propia existencia."
                  : "Dejalo vacío si no llevás la cuenta."
              }
            >
              <Input
                id="product-stock"
                inputMode="numeric"
                value={variants.length > 0 ? "" : stock}
                placeholder={variants.length > 0 ? "Por variante" : undefined}
                onChange={(event) => setStock(event.target.value)}
                aria-invalid={errors.stock ? true : undefined}
                className="h-11 rounded-xl bg-brand-cream"
                disabled={pending || variants.length > 0}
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
              key={`${storeId}-${categoriesVersion}`}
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

          <VariantsEditor
            rows={variants}
            errors={variantErrors}
            summary={errors.variants}
            currency={currency}
            disabled={pending}
            max={maxVariants}
            planName={
              usage && maxVariants < maxProductVariants ? usage.plan.name : null
            }
            onChange={setVariants}
          />
        </section>

        <section className="space-y-4 rounded-3xl border border-brand-line bg-white px-5 py-6 shadow-[0_10px_30px_rgba(38,58,53,0.06)] sm:px-7">
          <div className="space-y-1">
            <h2 className="font-serif text-2xl">Imágenes</h2>
            <p className="text-sm text-muted-foreground">
              Hasta {maxImages}
              {usage && maxImages < maxProductImages
                ? ` en tu plan ${usage.plan.name}`
                : ""}
              . La principal se muestra como miniatura del producto.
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
              maxFiles={maxImages - images.length}
              storeId={storeId}
              onChange={(url) => {
                if (url) {
                  setImages((current) =>
                    current.includes(url) || current.length >= maxImages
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
              Llegaste al máximo de {maxImages} imágenes
              {usage && maxImages < maxProductImages
                ? ` de tu plan ${usage.plan.name}`
                : ""}
              . Quitá una para agregar otra.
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
          disabled={busy || productsFull}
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

/**
 * The product's variants, such as sizes, colors or flavors: the buyer must
 * pick one. Each can have its own price (empty: the product's) and stock.
 */
function VariantsEditor({
  rows,
  errors,
  summary,
  currency,
  disabled,
  max,
  planName,
  onChange,
}: {
  rows: VariantRow[];
  errors: VariantErrors;
  summary?: string;
  currency: ProductCurrency;
  disabled: boolean;
  /** The most variants allowed, after the plan's limit. */
  max: number;
  /** The plan's name when it is what limits the variants. */
  planName: string | null;
  onChange: (rows: VariantRow[]) => void;
}) {
  function update(key: string, patch: Partial<VariantRow>) {
    onChange(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }
  const symbol = currency === "USD" ? "US$" : "C$";

  return (
    <div className="space-y-3 border-t border-brand-line pt-5">
      <div className="space-y-1">
        <h3 className="font-medium text-brand-ink">Variantes (opcional)</h3>
        <p className="text-xs text-muted-foreground">
          Tallas, colores o sabores. El cliente elige una al comprar. Dejá el
          precio vacío para usar el del producto.
        </p>
      </div>

      {rows.length > 0 ? (
        <ul className="space-y-3">
          {rows.map((row, index) => {
            const rowErrors = errors[row.key] ?? {};
            const label = row.name.trim() || `variante ${index + 1}`;
            return (
              <li
                key={row.key}
                className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-2xl border border-brand-line bg-brand-cream/50 p-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-start"
              >
                <div className="space-y-1">
                  <Label
                    htmlFor={`variant-name-${row.key}`}
                    className="text-xs"
                  >
                    Nombre
                  </Label>
                  <Input
                    id={`variant-name-${row.key}`}
                    value={row.name}
                    onChange={(event) =>
                      update(row.key, { name: event.target.value })
                    }
                    placeholder="Ej.: Talla M, Rojo, Fresa"
                    maxLength={100}
                    aria-invalid={rowErrors.name ? true : undefined}
                    className="h-10 rounded-xl bg-white"
                    disabled={disabled}
                  />
                  {rowErrors.name ? (
                    <p className="text-xs text-destructive">{rowErrors.name}</p>
                  ) : null}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Quitar ${label}`}
                  className="mt-6 text-destructive hover:text-destructive sm:order-last"
                  disabled={disabled}
                  onClick={() =>
                    onChange(rows.filter((entry) => entry.key !== row.key))
                  }
                >
                  <Trash2 aria-hidden="true" />
                </Button>
                <div className="space-y-1">
                  <Label
                    htmlFor={`variant-price-${row.key}`}
                    className="text-xs"
                  >
                    Precio ({symbol})
                  </Label>
                  <Input
                    id={`variant-price-${row.key}`}
                    inputMode="decimal"
                    value={row.price}
                    onChange={(event) =>
                      update(row.key, { price: event.target.value })
                    }
                    placeholder="Igual"
                    aria-invalid={rowErrors.price ? true : undefined}
                    className="h-10 rounded-xl bg-white"
                    disabled={disabled}
                  />
                  {rowErrors.price ? (
                    <p className="text-xs text-destructive">
                      {rowErrors.price}
                    </p>
                  ) : null}
                </div>
                <div className="space-y-1">
                  <Label
                    htmlFor={`variant-stock-${row.key}`}
                    className="text-xs"
                  >
                    Existencia
                  </Label>
                  <Input
                    id={`variant-stock-${row.key}`}
                    inputMode="numeric"
                    value={row.stock}
                    onChange={(event) =>
                      update(row.key, { stock: event.target.value })
                    }
                    placeholder="Sin contar"
                    aria-invalid={rowErrors.stock ? true : undefined}
                    className="h-10 rounded-xl bg-white"
                    disabled={disabled}
                  />
                  {rowErrors.stock ? (
                    <p className="text-xs text-destructive">
                      {rowErrors.stock}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      {summary ? <p className="text-sm text-destructive">{summary}</p> : null}

      {rows.length < max ? (
        <Button
          type="button"
          variant="outline"
          className="rounded-full bg-white"
          disabled={disabled}
          onClick={() => onChange([...rows, newVariantRow()])}
        >
          <Plus aria-hidden="true" />
          Agregar variante
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">
          Llegaste al máximo de {max} variantes
          {planName ? ` de tu plan ${planName}` : ""}.
        </p>
      )}
    </div>
  );
}
