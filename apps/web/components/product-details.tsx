"use client";

import {
  ChevronLeft,
  ChevronRight,
  Handshake,
  Mail,
  MessageCircle,
  Package,
  Phone,
  ShoppingCart,
  Store,
  Tag,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { type ComponentType, useEffect, useState } from "react";
import { ProductReviews } from "@/components/product-reviews";
import { QuantityStepper } from "@/components/quantity-stepper";
import { StarRating } from "@/components/star-rating";
import { Badge } from "@/components/ui/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button, buttonVariants } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { ViewTracker } from "@/components/view-tracker";
import { avatarUrl } from "@/lib/avatar";
import { cartLineKey, otherCartStore, useCartStore } from "@/lib/cart";
import { useCartDrawer } from "@/lib/cart-drawer";
import {
  formatProductPrice,
  type PublicProduct,
  type PublicVariant,
} from "@/lib/products";
import { cn } from "@/lib/utils";
import { whatsappNumber } from "@/lib/whatsapp";

type OrderLink = {
  href: string;
  label: string;
  icon: ComponentType<{ "aria-hidden"?: boolean; "data-icon"?: string }>;
  external: boolean;
};

/**
 * How a visitor orders: there is no checkout yet, so the order goes to the
 * store by WhatsApp when it has one, otherwise by phone, otherwise by email.
 */
function orderLink(
  product: PublicProduct,
  quantity: number,
  pageUrl: string,
): OrderLink {
  let price = "";
  if (product.price !== null) {
    const each = formatProductPrice(product.price, product.currency);
    price =
      quantity > 1
        ? ` (${each} c/u, total ${formatProductPrice(product.price * quantity, product.currency)})`
        : ` (${each})`;
  }
  const message = `Hola ${product.store.name}, quiero pedir: ${quantity} × ${product.name}${price}.${
    pageUrl ? `\n${pageUrl}` : ""
  }`;

  const whatsapp = whatsappNumber(product.store.whatsapp);
  if (whatsapp) {
    return {
      href: `https://wa.me/${whatsapp}?text=${encodeURIComponent(message)}`,
      label: "Pedir por WhatsApp",
      icon: MessageCircle,
      external: true,
    };
  }
  const phone = product.store.phone?.replace(/[^\d+]/g, "");
  if (phone) {
    return {
      href: `tel:${phone}`,
      label: "Llamar para pedir",
      icon: Phone,
      external: false,
    };
  }
  const params = new URLSearchParams({
    subject: `Pedido: ${product.name}`,
    body: message,
  });
  return {
    href: `mailto:${product.store.email}?${params.toString().replace(/\+/g, "%20")}`,
    label: "Pedir por correo",
    icon: Mail,
    external: false,
  };
}

function OrderButton({
  order,
  className,
}: {
  order: OrderLink;
  className?: string;
}) {
  const Icon = order.icon;
  return (
    <a
      href={order.href}
      target={order.external ? "_blank" : undefined}
      rel={order.external ? "noopener noreferrer" : undefined}
      className={buttonVariants({
        variant: "outline",
        size: "lg",
        className: cn("h-12 rounded-full px-6 text-base", className),
      })}
    >
      <Icon aria-hidden data-icon="inline-start" />
      {order.label}
    </a>
  );
}

function ProductImage({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  return (
    // biome-ignore lint/performance/noImgElement: product images come from the storage host
    <img src={src} alt={alt} className={cn("size-full", className)} />
  );
}

/** The main image, arrows to move between images, and the thumbnails. */
function ProductGallery({ images, name }: { images: string[]; name: string }) {
  const [index, setIndex] = useState(0);
  const count = images.length;
  const current = images[index];
  const step = (delta: number) =>
    setIndex((value) => (value + delta + count) % count);

  if (!current) {
    return (
      <div className="flex aspect-square flex-col items-center justify-center gap-3 rounded-3xl border border-brand-line bg-brand-cream text-brand">
        <Package aria-hidden="true" className="size-12 opacity-60" />
        <p className="text-sm text-muted-foreground">Sin fotos por ahora</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 sm:gap-4 lg:flex-row-reverse lg:items-start">
      <figure
        className="relative min-w-0 flex-1"
        aria-roledescription="galería"
        aria-label={`Imágenes de ${name}`}
      >
        <div className="aspect-square overflow-hidden rounded-3xl border border-brand-line bg-white">
          <ProductImage
            key={current}
            src={current}
            alt={count > 1 ? `${name}, imagen ${index + 1} de ${count}` : name}
            className="animate-in object-contain p-4 duration-300 fade-in sm:p-6"
          />
        </div>
        {count > 1 ? (
          <>
            <div className="absolute inset-x-4 top-1/2 flex -translate-y-1/2 justify-between">
              <Button
                type="button"
                variant="secondary"
                size="icon"
                aria-label="Imagen anterior"
                className="size-16 rounded-full bg-white/95 shadow-xl border border-brand-line backdrop-blur hover:bg-white"
                onClick={() => step(-1)}
              >
                <ChevronLeft aria-hidden className="size-8" />
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                aria-label="Imagen siguiente"
                className="size-16 rounded-full bg-white/95 shadow-xl border border-brand-line backdrop-blur hover:bg-white"
                onClick={() => step(1)}
              >
                <ChevronRight aria-hidden className="size-8" />
              </Button>
            </div>
            <figcaption className="absolute right-3 bottom-3 rounded-full bg-brand-ink/75 px-3 py-1 text-xs font-medium text-white tabular-nums">
              {index + 1} / {count}
            </figcaption>
          </>
        ) : null}
      </figure>

      {count > 1 ? (
        <ul className="grid grid-cols-5 gap-2 sm:gap-3 lg:w-20 lg:shrink-0 lg:grid-cols-1 lg:gap-2">
          {images.map((image, position) => (
            <li key={image}>
              <button
                type="button"
                aria-label={`Ver imagen ${position + 1} de ${count}`}
                aria-current={position === index ? "true" : undefined}
                onClick={() => setIndex(position)}
                className={cn(
                  "block aspect-square w-full overflow-hidden rounded-2xl border-2 bg-white transition focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                  position === index
                    ? "border-brand"
                    : "border-transparent opacity-70 hover:opacity-100",
                )}
              >
                <ProductImage src={image} alt="" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** The store selling the product: logo, name and description, linking to it. */
function StoreCard({ store }: { store: PublicProduct["store"] }) {
  const description = store.description?.trim();
  return (
    <Link
      href={`/stores/${encodeURIComponent(store.slug)}`}
      className="group flex items-start gap-4 rounded-3xl border border-brand-line bg-white p-4 transition-colors hover:bg-brand-cream/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:p-5"
    >
      {store.logoUrl ? (
        // biome-ignore lint/performance/noImgElement: the logo is an external upload URL
        <img
          src={store.logoUrl}
          alt=""
          className="size-14 shrink-0 rounded-full border border-brand-line object-cover"
        />
      ) : (
        <Image
          src={avatarUrl(store.name)}
          alt=""
          width={56}
          height={56}
          className="size-14 shrink-0 rounded-full"
        />
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-xs text-muted-foreground">Vendido por</span>
        <span className="flex items-center gap-1 font-semibold text-brand-ink group-hover:text-brand">
          <span className="truncate">{store.name}</span>
          <ChevronRight
            aria-hidden="true"
            className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5"
          />
        </span>
        <StarRating value={store.avgRating} count={store.reviewCount} />
        {description ? (
          <span className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">
            {description}
          </span>
        ) : null}
      </span>
    </Link>
  );
}

function AddToCartButton({
  product,
  variant,
  quantity,
  className,
}: {
  /** The product as chosen: price and sold out of the variant, if any. */
  product: PublicProduct;
  variant: PublicVariant | null;
  quantity: number;
  className?: string;
}) {
  const needsChoice = product.variants.length > 0 && variant === null;
  const addItem = useCartStore((state) => state.addItem);
  const showAdded = useCartDrawer((state) => state.showAdded);
  const items = useCartStore((state) => state.items);
  const [notice, setNotice] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  // The saved cart is read in the browser, after the server's render.
  useEffect(() => {
    setReady(useCartStore.persist.hasHydrated());
    return useCartStore.persist.onFinishHydration(() => setReady(true));
  }, []);
  const blockedBy = ready ? otherCartStore(items, product.store.id) : null;

  function add() {
    const added = addItem(
      {
        productId: product.id,
        variantId: variant?.id ?? null,
        variantName: variant?.name ?? null,
        name: product.name,
        price: product.price,
        currency: product.currency,
        imageUrl: product.images[0] ?? null,
        storeId: product.store.id,
        storeName: product.store.name,
        storeSlug: product.store.slug,
      },
      quantity,
    );
    if (!added) {
      setNotice(null);
      return;
    }
    setNotice(
      quantity === 1
        ? "Se agregó 1 al carrito."
        : `Se agregaron ${quantity} al carrito.`,
    );
    showAdded(
      cartLineKey({ productId: product.id, variantId: variant?.id ?? null }),
      quantity,
    );
  }

  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <Button
        type="button"
        size="lg"
        className="h-12 w-full rounded-full px-6 text-base"
        onClick={add}
        disabled={product.soldOut || needsChoice || blockedBy !== null}
      >
        <ShoppingCart aria-hidden data-icon="inline-start" />
        {product.soldOut
          ? "Agotado"
          : needsChoice
            ? "Elegí una opción"
            : "Agregar al carrito"}
      </Button>
      {product.soldOut || needsChoice ? null : blockedBy ? (
        <p role="status" className="text-center text-sm text-brand-ink">
          Tu carrito tiene productos de {blockedBy}. Creá ese pedido o{" "}
          <Link href="/cart" className="font-medium underline">
            vaciá el carrito
          </Link>{" "}
          para comprar en otra tienda.
        </p>
      ) : notice ? (
        <p role="status" className="text-center text-sm text-brand-ink">
          {notice}
        </p>
      ) : null}
    </div>
  );
}

function Price({
  product,
  soldOut,
}: {
  product: PublicProduct;
  soldOut: boolean;
}) {
  if (soldOut) {
    return (
      <div className="flex flex-col gap-1">
        {product.price === null ? null : (
          <p className="font-semibold text-3xl text-muted-foreground tabular-nums tracking-tight">
            {formatProductPrice(product.price, product.currency)}
          </p>
        )}
        <p className="text-base font-semibold text-brand-ink">
          {!product.soldOut
            ? "Esta opción está agotada por ahora."
            : "Agotado: la tienda no tiene unidades por ahora."}
        </p>
      </div>
    );
  }
  return product.price === null ? (
    <p className="text-lg font-medium text-muted-foreground">
      Consultá el precio con la tienda
    </p>
  ) : (
    <p className="font-semibold text-3xl text-brand tabular-nums tracking-tight">
      {formatProductPrice(product.price, product.currency)}
    </p>
  );
}

/** The product's choices (sizes, colors, flavors): the buyer picks one. */
function VariantPicker({
  product,
  value,
  onChange,
}: {
  product: PublicProduct;
  value: string | null;
  onChange: (variantId: string) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium text-brand-ink">
        Elegí una opción
      </legend>
      <div className="flex flex-wrap gap-2">
        {product.variants.map((variant) => {
          const selected = variant.id === value;
          const ownPrice =
            variant.price !== null && variant.price !== product.price
              ? formatProductPrice(variant.price, product.currency)
              : null;
          return (
            <button
              key={variant.id}
              type="button"
              aria-pressed={selected}
              disabled={variant.soldOut}
              onClick={() => onChange(variant.id)}
              className={cn(
                "flex min-h-10 flex-col items-start rounded-2xl border px-4 py-2 text-left text-sm transition-colors focus-visible:ring-3 focus-visible:ring-brand/30 focus-visible:outline-none",
                selected
                  ? "border-brand bg-brand text-white"
                  : "border-brand-line bg-white text-brand-ink hover:border-brand",
                variant.soldOut &&
                  "cursor-not-allowed border-dashed bg-brand-cream/40 text-muted-foreground hover:border-brand-line",
              )}
            >
              <span
                className={cn("font-medium", variant.soldOut && "line-through")}
              >
                {variant.name}
              </span>
              {variant.soldOut ? (
                <span className="text-xs">Agotado</span>
              ) : ownPrice ? (
                <span
                  className={cn(
                    "text-xs tabular-nums",
                    selected ? "text-white/80" : "text-muted-foreground",
                  )}
                >
                  {ownPrice}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** A product's public page: gallery, name, price, description and ordering. */
export function ProductDetails({ product: base }: { product: PublicProduct }) {
  const [variantId, setVariantId] = useState<string | null>(null);
  const variant = base.variants.find((entry) => entry.id === variantId) ?? null;
  // The product as chosen: a variant's name, price and stock replace the
  // product's in the price, the totals and the order message.
  const product: PublicProduct = variant
    ? {
        ...base,
        name: `${base.name} (${variant.name})`,
        price: variant.price ?? base.price,
      }
    : base;
  const soldOut = base.soldOut || (variant?.soldOut ?? false);
  // The link to this page goes in the order message, once the browser knows it.
  const [pageUrl, setPageUrl] = useState("");
  useEffect(() => {
    setPageUrl(window.location.href);
  }, []);
  const [quantity, setQuantity] = useState(1);
  const order = orderLink(product, quantity, pageUrl);
  const needsChoice = base.variants.length > 0 && variant === null;
  const total =
    product.price === null
      ? null
      : formatProductPrice(product.price * quantity, product.currency);
  const storeHref = `/stores/${encodeURIComponent(product.store.slug)}`;
  const description = product.description?.trim();

  return (
    <article className="flex flex-col gap-6 sm:gap-8">
      <ViewTracker storeId={base.store.id} productId={base.id} />
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href={storeHref} />}>
              {product.store.name}
            </BreadcrumbLink>
          </BreadcrumbItem>
          {product.category ? (
            <>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbLink
                  render={
                    <Link
                      href={`${storeHref}?category=${encodeURIComponent(product.category.id)}`}
                    />
                  }
                >
                  {product.category.name}
                </BreadcrumbLink>
              </BreadcrumbItem>
            </>
          ) : null}
          <BreadcrumbSeparator />
          <BreadcrumbItem className="min-w-0">
            <BreadcrumbPage className="truncate">{base.name}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,450px)] md:items-start lg:gap-12">
        <div className="flex flex-col gap-4 sm:gap-6">
          <ProductGallery images={product.images} name={product.name} />
          <StoreCard store={product.store} />
          <ProductReviews productId={product.id} />
        </div>

        <div className="flex flex-col gap-6 rounded-3xl border border-brand-line bg-white p-5 shadow-[0_12px_40px_rgba(38,58,53,0.06)] sm:p-8 md:sticky md:top-24">
          <header className="flex flex-col gap-3">
            {product.category ? (
              <Badge variant="secondary" className="w-fit">
                <Tag aria-hidden data-icon="inline-start" />
                {product.category.name}
              </Badge>
            ) : null}
            <h1 className="font-serif text-3xl leading-tight text-brand-ink text-balance sm:text-4xl">
              {base.name}
            </h1>
            <Link
              href={storeHref}
              className="flex w-fit items-center gap-1.5 text-sm font-medium text-brand underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none"
            >
              <Store aria-hidden="true" className="size-4" />
              {product.store.name}
            </Link>
            <StarRating value={product.avgRating} count={product.reviewCount} />
            <Price product={product} soldOut={soldOut} />
          </header>

          {base.variants.length > 0 && !base.soldOut ? (
            <VariantPicker
              product={base}
              value={variantId}
              onChange={setVariantId}
            />
          ) : null}

          <div className="hidden flex-col gap-3 md:flex">
            <div
              className={cn(
                "flex items-center justify-between gap-4",
                (soldOut || needsChoice) && "hidden",
              )}
            >
              <QuantityStepper value={quantity} onChange={setQuantity} />
              {total ? (
                <p className="text-right text-sm text-muted-foreground">
                  Total{" "}
                  <span className="block text-lg font-semibold text-brand-ink tabular-nums">
                    {total}
                  </span>
                </p>
              ) : null}
            </div>
            <AddToCartButton
              product={{ ...product, soldOut }}
              variant={variant}
              quantity={quantity}
            />
            <OrderButton order={order} className="w-full" />
            <Link
              href={storeHref}
              className={buttonVariants({
                variant: "outline",
                size: "lg",
                className: "h-12 w-full rounded-full text-base",
              })}
            >
              <Store aria-hidden data-icon="inline-start" />
              Ver más de esta tienda
            </Link>
          </div>

          <p className="flex items-start gap-2.5 rounded-2xl bg-brand-cream/60 p-3 text-sm text-brand-ink">
            <Handshake
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-brand"
            />
            Coordinás el pago y la entrega directamente con la tienda.
          </p>

          <Separator />

          <section className="flex flex-col gap-2">
            <h2 className="font-semibold text-brand-ink">Descripción</h2>
            {description ? (
              <p className="text-sm leading-relaxed whitespace-pre-line text-brand-ink/85">
                {description}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                La tienda todavía no agregó una descripción.
              </p>
            )}
          </section>
        </div>
      </div>

      {/* On phones the order button stays within reach of the thumb. */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-brand-line bg-white/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(38,58,53,0.08)] backdrop-blur md:hidden">
        <div className="mx-auto flex max-w-[1400px] flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate text-muted-foreground">
              {product.name}
            </span>
            <span className="shrink-0 font-semibold text-brand tabular-nums">
              {soldOut
                ? "Agotado"
                : needsChoice
                  ? "Elegí una opción"
                  : (total ?? "Consultar precio")}
            </span>
          </div>
          <div className="flex items-center gap-3">
            {soldOut || needsChoice ? null : (
              <QuantityStepper value={quantity} onChange={setQuantity} />
            )}
            <AddToCartButton
              product={{ ...product, soldOut }}
              variant={variant}
              quantity={quantity}
              className="min-w-0 flex-1"
            />
          </div>
          <OrderButton order={order} className="w-full" />
        </div>
      </div>
    </article>
  );
}

/** Placeholder with the page's shape while the product loads. */
export function ProductDetailsSkeleton() {
  return (
    <div className="flex flex-col gap-6 sm:gap-8" aria-hidden="true">
      <Skeleton className="h-4 w-56" />
      <div className="grid gap-8 md:grid-cols-2 lg:gap-12">
        <div className="flex flex-col gap-3 sm:gap-4">
          <Skeleton className="aspect-square rounded-3xl" />
          <div className="grid grid-cols-5 gap-2 sm:gap-3">
            {[0, 1, 2, 3, 4].map((item) => (
              <Skeleton key={item} className="aspect-square rounded-2xl" />
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-4 rounded-3xl border border-brand-line bg-white p-5 sm:p-8">
          <Skeleton className="h-5 w-24 rounded-full" />
          <Skeleton className="h-9 w-4/5" />
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-12 w-full rounded-full" />
          <Skeleton className="h-12 w-full rounded-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    </div>
  );
}
