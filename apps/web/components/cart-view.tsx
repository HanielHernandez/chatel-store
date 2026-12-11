"use client";

import {
  ArrowLeft,
  Handshake,
  LogIn,
  Package,
  ShoppingCart,
  Store,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { QuantityStepper } from "@/components/quantity-stepper";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  type CartItem,
  type CartStoreGroup,
  cartItemCount,
  cartTotals,
  groupCartByStore,
  useCartStore,
} from "@/lib/cart";
import { formatProductPrice } from "@/lib/products";
import { callbackParam, loginPathWithCallback } from "@/lib/roles";
import { useSessionStore } from "@/lib/session";
import { cn } from "@/lib/utils";

const cartPath = "/cart";

/** True once the saved cart has been read from the browser's storage. */
function useCartHydrated(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(useCartStore.persist.hasHydrated());
    return useCartStore.persist.onFinishHydration(() => setReady(true));
  }, []);
  return ready;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** One line per currency, or "Sin precio" when nothing has a price. */
function TotalLines({
  items,
  className,
}: {
  items: CartItem[];
  className?: string;
}) {
  const { amounts } = cartTotals(items);
  if (amounts.length === 0) {
    return <span className={className}>Sin precio</span>;
  }
  return (
    <span className={cn("flex flex-col items-end", className)}>
      {amounts.map(({ currency, amount }) => (
        <span key={currency ?? "none"} className="tabular-nums">
          {formatProductPrice(amount, currency)}
        </span>
      ))}
    </span>
  );
}

/** The cart page: products grouped by store, and the summary column. */
export function CartView() {
  const ready = useCartHydrated();
  const items = useCartStore((state) => state.items);

  if (!ready) {
    return <CartSkeleton />;
  }

  const groups = groupCartByStore(items);

  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-serif text-4xl text-brand-ink sm:text-5xl">
            Tu carrito
          </h1>
          {items.length > 0 ? (
            <p className="text-sm text-muted-foreground">
              Los productos quedan agrupados por tienda. Cada negocio confirma
              su parte.
            </p>
          ) : null}
        </div>
        <Link
          href="/products"
          className="flex items-center gap-1.5 text-sm font-medium text-brand-ink underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Seguir comprando
        </Link>
      </header>

      {items.length === 0 ? (
        <EmptyCart />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-8">
          <div className="flex flex-col gap-5">
            {groups.map((group) => (
              <StoreGroup key={group.storeId} group={group} />
            ))}
          </div>
          <CartSummary groups={groups} items={items} />
        </div>
      )}
    </div>
  );
}

function StoreGroup({ group }: { group: CartStoreGroup }) {
  return (
    <section
      aria-labelledby={`cart-store-${group.storeId}`}
      className="flex flex-col gap-4 rounded-3xl border border-brand-line bg-white p-4 sm:p-6"
    >
      <h2
        id={`cart-store-${group.storeId}`}
        className="text-lg font-semibold text-brand-ink"
      >
        <Link
          href={`/stores/${encodeURIComponent(group.storeSlug)}`}
          className="inline-flex items-center gap-2 underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none"
        >
          <Store aria-hidden="true" className="size-4 text-brand" />
          {group.storeName}
        </Link>
      </h2>
      <ul className="flex flex-col divide-y divide-brand-line">
        {group.items.map((item) => (
          <CartLine key={item.productId} item={item} />
        ))}
      </ul>
      <div className="flex items-start justify-between gap-4 border-t border-brand-line pt-4 text-sm">
        <span className="text-muted-foreground">Subtotal de la tienda</span>
        <TotalLines items={group.items} className="font-semibold text-brand" />
      </div>
    </section>
  );
}

function CartLine({ item }: { item: CartItem }) {
  const setQuantity = useCartStore((state) => state.setQuantity);
  const removeItem = useCartStore((state) => state.removeItem);
  const productHref = `/products/${encodeURIComponent(item.productId)}`;

  return (
    <li className="flex gap-3 py-4 first:pt-0 last:pb-0 sm:gap-4">
      <Link
        href={productHref}
        tabIndex={-1}
        aria-hidden="true"
        className="size-16 shrink-0 overflow-hidden rounded-2xl bg-brand-cream sm:size-24"
      >
        {item.imageUrl ? (
          // biome-ignore lint/performance/noImgElement: product images come from the storage host
          <img src={item.imageUrl} alt="" className="size-full object-cover" />
        ) : (
          <span className="flex size-full items-center justify-center text-brand/60">
            <Package className="size-6" />
          </span>
        )}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <Link
            href={productHref}
            className="line-clamp-2 font-medium text-brand-ink underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none"
          >
            {item.name}
          </Link>
          <p className="text-sm text-muted-foreground tabular-nums">
            {item.price === null
              ? "Consultá el precio con la tienda"
              : `${formatProductPrice(item.price, item.currency)} c/u`}
          </p>
        </div>
        <div className="flex items-center justify-between gap-2 sm:justify-end sm:gap-4">
          <QuantityStepper
            value={item.quantity}
            onChange={(quantity) => setQuantity(item.productId, quantity)}
            label={`Cantidad de ${item.name}`}
            className="h-10 [&_button]:size-9"
          />
          <p className="flex-1 text-right text-sm font-semibold text-brand-ink tabular-nums sm:min-w-24 sm:flex-none sm:text-base">
            {item.price === null
              ? "—"
              : formatProductPrice(item.price * item.quantity, item.currency)}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="icon-lg"
            aria-label={`Quitar ${item.name} del carrito`}
            className="rounded-full text-muted-foreground hover:text-destructive"
            onClick={() => removeItem(item.productId)}
          >
            <Trash2 aria-hidden />
          </Button>
        </div>
      </div>
    </li>
  );
}

function CartSummary({
  groups,
  items,
}: {
  groups: CartStoreGroup[];
  items: CartItem[];
}) {
  const { unpriced } = cartTotals(items);

  return (
    <aside
      aria-labelledby="cart-summary"
      className="flex flex-col gap-5 rounded-3xl bg-brand-ink p-6 text-white sm:p-7 lg:sticky lg:top-24"
    >
      <div className="flex flex-col gap-2">
        <h2 id="cart-summary" className="font-serif text-2xl">
          Resumen
        </h2>
        <p className="text-sm text-brand-peach">
          {plural(groups.length, "tienda", "tiendas")} ·{" "}
          {plural(cartItemCount(items), "producto", "productos")}
        </p>
      </div>

      <ul className="flex flex-col gap-3 text-sm">
        {groups.map((group) => (
          <li
            key={group.storeId}
            className="flex items-start justify-between gap-4"
          >
            <span className="min-w-0 truncate">{group.storeName}</span>
            <TotalLines items={group.items} />
          </li>
        ))}
      </ul>

      <div className="flex items-start justify-between gap-4 border-t border-white/15 pt-4">
        <span className="font-semibold text-brand-peach">Total estimado</span>
        <TotalLines items={items} className="text-xl font-semibold" />
      </div>

      {unpriced > 0 ? (
        <p className="text-xs text-white/70">
          {unpriced === 1
            ? "1 producto no tiene precio publicado; la tienda te lo confirma."
            : `${unpriced} productos no tienen precio publicado; las tiendas te los confirman.`}
        </p>
      ) : null}

      <SummaryAction />

      <p className="flex items-start gap-2.5 text-xs text-white/70">
        <Handshake aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        Coordinás el pago y la entrega directamente con cada tienda.
      </p>
    </aside>
  );
}

/**
 * "Crear pedido" for a signed-in visitor; otherwise a message and a login
 * button that brings them back to the cart.
 */
function SummaryAction() {
  const user = useSessionStore((state) => state.user);
  const status = useSessionStore((state) => state.status);
  const loadSession = useSessionStore((state) => state.loadSession);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (useSessionStore.getState().status === "unknown") {
      void loadSession();
    }
  }, [loadSession]);

  if (status === "unknown") {
    return <Skeleton className="h-12 w-full rounded-full bg-white/15" />;
  }

  if (!user) {
    return (
      <div className="flex flex-col gap-3 rounded-2xl bg-white/10 p-4">
        <p className="text-sm">
          Ingresá a tu cuenta para crear tu pedido. Tu carrito se guarda y
          volvés aquí después de ingresar.
        </p>
        <Link
          href={loginPathWithCallback(cartPath)}
          className={buttonVariants({
            size: "lg",
            className: "h-12 w-full rounded-full text-base",
          })}
        >
          <LogIn aria-hidden data-icon="inline-start" />
          Ingresar
        </Link>
        <p className="text-center text-sm text-white/70">
          ¿No tenés cuenta?{" "}
          <Link
            href={`/register?${callbackParam}=${encodeURIComponent(cartPath)}`}
            className="text-white underline underline-offset-4"
          >
            Creá una
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        size="lg"
        className="h-12 w-full rounded-full text-base"
        // Sending the order is not built yet: the button only shows a notice.
        onClick={() =>
          setNotice("Muy pronto vas a poder enviar tu pedido desde aquí.")
        }
      >
        Crear pedido
      </Button>
      {notice ? (
        <p role="status" className="text-center text-sm text-brand-peach">
          {notice}
        </p>
      ) : null}
    </div>
  );
}

function EmptyCart() {
  return (
    <div className="flex flex-col items-center gap-3 rounded-3xl border border-dashed border-brand-line bg-brand-cream px-6 py-14 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-white text-brand shadow-sm">
        <ShoppingCart aria-hidden="true" className="size-5" />
      </span>
      <p className="font-medium text-brand-ink">Tu carrito está vacío</p>
      <p className="max-w-sm text-sm text-muted-foreground">
        Agregá productos desde las tiendas y aparecen aquí, agrupados por
        tienda.
      </p>
      <Link
        href="/products"
        className={buttonVariants({
          size: "lg",
          className: "mt-2 h-11 rounded-full px-6",
        })}
      >
        Explorar productos
      </Link>
    </div>
  );
}

/** Placeholder with the page's shape while the saved cart is read. */
function CartSkeleton() {
  return (
    <div className="flex flex-col gap-6 sm:gap-8" aria-hidden="true">
      <Skeleton className="h-12 w-56" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-8">
        <Skeleton className="h-72 rounded-3xl" />
        <Skeleton className="h-80 rounded-3xl" />
      </div>
    </div>
  );
}
