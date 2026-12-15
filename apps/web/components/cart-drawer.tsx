"use client";

import {
  CheckCircle2,
  Package,
  ShoppingBag,
  Store,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { QuantityStepper } from "@/components/quantity-stepper";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  type CartItem,
  cartItemCount,
  cartLineKey,
  cartTotals,
  groupCartByStore,
  useCartStore,
} from "@/lib/cart";
import { useCartDrawer } from "@/lib/cart-drawer";
import { formatProductPrice } from "@/lib/products";
import { cn } from "@/lib/utils";

const checkoutPath = "/cart";

/**
 * The cart in a side panel: it slides in when a product is added, lists what
 * is in the cart and leads to the checkout with "Realizar pedido".
 */
export function CartDrawer() {
  const open = useCartDrawer((state) => state.open);
  const setOpen = useCartDrawer((state) => state.setOpen);
  const addedKey = useCartDrawer((state) => state.addedKey);
  const addedQuantity = useCartDrawer((state) => state.addedQuantity);
  const items = useCartStore((state) => state.items);
  const added = items.find((item) => cartLineKey(item) === addedKey) ?? null;
  const count = cartItemCount(items);
  const groups = groupCartByStore(items);
  const close = () => setOpen(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        side="right"
        className="w-[88%] gap-0 bg-white data-[side=right]:w-[88%] data-[side=right]:sm:w-full data-[side=right]:sm:max-w-sm"
      >
        <SheetHeader className="border-b border-brand-line px-5 py-4 pr-14">
          <SheetTitle className="flex items-center gap-2 font-serif text-2xl text-brand-ink">
            {added ? (
              <>
                <CheckCircle2
                  aria-hidden
                  className="size-6 shrink-0 text-brand"
                />
                Agregado al carrito
              </>
            ) : (
              "Tu carrito"
            )}
          </SheetTitle>
          <SheetDescription>
            {count === 0
              ? "Tu carrito está vacío."
              : `${count} ${count === 1 ? "producto" : "productos"} en tu carrito`}
          </SheetDescription>
        </SheetHeader>

        {added ? <AddedItem item={added} quantity={addedQuantity} /> : null}

        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
            <span className="flex size-14 items-center justify-center rounded-full bg-brand-cream text-brand">
              <ShoppingBag aria-hidden className="size-6" />
            </span>
            <p className="text-sm text-muted-foreground">
              Agregá productos para armar tu pedido.
            </p>
            <Link
              href="/products"
              onClick={close}
              className={cn(
                buttonVariants({ variant: "outline" }),
                "rounded-full",
              )}
            >
              Ver productos
            </Link>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto overscroll-contain px-5">
            {groups.map((group) => (
              <section
                key={group.storeId}
                aria-label={group.storeName}
                className="py-4"
              >
                <Link
                  href={`/stores/${encodeURIComponent(group.storeSlug)}`}
                  onClick={close}
                  className="mb-2 inline-flex items-center gap-2 text-sm font-semibold text-brand-ink underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none"
                >
                  <Store aria-hidden className="size-4 text-brand" />
                  {group.storeName}
                </Link>
                <ul className="flex flex-col divide-y divide-brand-line">
                  {group.items.map((item) => (
                    <DrawerLine
                      key={cartLineKey(item)}
                      item={item}
                      onNavigate={close}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}

        {items.length > 0 ? (
          <SheetFooter className="mt-0 gap-3 border-t border-brand-line px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="flex items-start justify-between gap-4 text-sm">
              <span className="text-muted-foreground">Subtotal</span>
              <Subtotal items={items} />
            </div>
            <Link
              href={checkoutPath}
              onClick={close}
              className={cn(
                buttonVariants({ size: "lg" }),
                "h-12 w-full rounded-full text-base",
              )}
            >
              Realizar pedido
            </Link>
            <Button
              type="button"
              variant="ghost"
              className="h-10 rounded-full text-brand-ink"
              onClick={close}
            >
              Seguir comprando
            </Button>
          </SheetFooter>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

/** The product just added, on top, as Etsy and Amazon show it. */
function AddedItem({ item, quantity }: { item: CartItem; quantity: number }) {
  return (
    <div
      role="status"
      className="mx-5 mt-4 flex items-center gap-3 rounded-2xl bg-brand-cream p-3"
    >
      <span className="size-14 shrink-0 overflow-hidden rounded-xl bg-white">
        {item.imageUrl ? (
          // biome-ignore lint/performance/noImgElement: product images come from the storage host
          <img src={item.imageUrl} alt="" className="size-full object-cover" />
        ) : (
          <span className="flex size-full items-center justify-center text-brand/60">
            <Package aria-hidden className="size-5" />
          </span>
        )}
      </span>
      <div className="flex min-w-0 flex-col gap-0.5 text-sm">
        <span className="line-clamp-2 font-medium text-brand-ink">
          {item.name}
          {item.variantName && !item.name.includes(item.variantName)
            ? ` (${item.variantName})`
            : ""}
        </span>
        <span className="text-muted-foreground">
          {quantity === 1 ? "Se agregó 1" : `Se agregaron ${quantity}`}
          {item.price === null
            ? ""
            : ` · ${formatProductPrice(item.price, item.currency)} c/u`}
        </span>
      </div>
    </div>
  );
}

function Subtotal({ items }: { items: CartItem[] }) {
  const { amounts } = cartTotals(items);
  if (amounts.length === 0) {
    return <span className="font-semibold text-brand-ink">Sin precio</span>;
  }
  return (
    <span className="flex flex-col items-end font-semibold text-brand-ink">
      {amounts.map(({ currency, amount }) => (
        <span key={currency ?? "none"} className="tabular-nums">
          {formatProductPrice(amount, currency)}
        </span>
      ))}
    </span>
  );
}

function DrawerLine({
  item,
  onNavigate,
}: {
  item: CartItem;
  onNavigate: () => void;
}) {
  const setQuantity = useCartStore((state) => state.setQuantity);
  const removeItem = useCartStore((state) => state.removeItem);
  const productHref = `/products/${encodeURIComponent(item.productId)}`;
  const key = cartLineKey(item);

  return (
    <li className="flex gap-3 py-3">
      <Link
        href={productHref}
        onClick={onNavigate}
        tabIndex={-1}
        aria-hidden="true"
        className="size-16 shrink-0 overflow-hidden rounded-2xl bg-brand-cream"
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
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col">
            <Link
              href={productHref}
              onClick={onNavigate}
              className="line-clamp-2 text-sm font-medium text-brand-ink underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none"
            >
              {item.name}
            </Link>
            {item.variantName && !item.name.includes(item.variantName) ? (
              <span className="text-xs text-muted-foreground">
                {item.variantName}
              </span>
            ) : null}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Quitar ${item.name} del carrito`}
            className="-mt-1 -mr-2 shrink-0 rounded-full text-muted-foreground hover:text-destructive"
            onClick={() => removeItem(key)}
          >
            <Trash2 aria-hidden />
          </Button>
        </div>
        <div className="flex items-center justify-between gap-2">
          <QuantityStepper
            value={item.quantity}
            onChange={(quantity) => setQuantity(key, quantity)}
            label={`Cantidad de ${item.name}`}
            className="h-9 [&_button]:size-8"
          />
          <span className="text-sm font-semibold text-brand-ink tabular-nums">
            {item.price === null
              ? "Precio a consultar"
              : formatProductPrice(item.price * item.quantity, item.currency)}
          </span>
        </div>
      </div>
    </li>
  );
}
