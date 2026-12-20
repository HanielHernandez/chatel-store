"use client";

import {
  ArrowLeft,
  Banknote,
  Bike,
  CheckCircle2,
  Handshake,
  Landmark,
  LogIn,
  type LucideIcon,
  MessageCircle,
  Package,
  ShoppingCart,
  Store,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LegalConsentNote } from "@/components/legal-page";
import { OrderWhatsAppButton } from "@/components/order-whatsapp-button";
import { QuantityStepper } from "@/components/quantity-stepper";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ApiRequestError } from "@/lib/api";
import {
  type CartItem,
  type CartStoreGroup,
  cartItemCount,
  cartLineKey,
  cartTotals,
  groupCartByStore,
  useCartStore,
} from "@/lib/cart";
import { type CheckoutStores, useCheckoutStores } from "@/lib/checkout-stores";
import {
  createOrder,
  type FulfillmentKind,
  type Order,
  type PaymentMethod,
  paymentMethodLabels,
} from "@/lib/orders";
import { formatProductPrice } from "@/lib/products";
import { getProfile } from "@/lib/profile";
import {
  callbackParam,
  loginPathWithCallback,
  myOrdersPath,
} from "@/lib/roles";
import { useSessionStore } from "@/lib/session";
import { cn } from "@/lib/utils";
import { orderWhatsAppUrl } from "@/lib/whatsapp";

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

type DeliveryFee = { currency: "NIO" | "USD"; amount: number };

/** One line per currency, or "Sin precio" when nothing has a price. */
function TotalLines({
  items,
  fees = [],
  className,
}: {
  items: CartItem[];
  /** Delivery fees to add, each in its currency. */
  fees?: DeliveryFee[];
  className?: string;
}) {
  const amounts = cartTotals(items).amounts.map((total) => ({ ...total }));
  for (const fee of fees) {
    const total = amounts.find((entry) => entry.currency === fee.currency);
    if (total) {
      total.amount += fee.amount;
    } else {
      amounts.push({ ...fee });
    }
  }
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

/**
 * Names the products the store ran out of, from an `OUT_OF_STOCK` answer:
 * "Queso: agotado. Pan: quedan 2." Null for any other error.
 */
function stockProblem(
  error: ApiRequestError,
  items: CartItem[],
): string | null {
  if (error.code !== "OUT_OF_STOCK") {
    return null;
  }
  const short = (error.details as { items?: unknown } | null)?.items;
  if (!Array.isArray(short) || short.length === 0) {
    return null;
  }
  return short
    .map(
      (entry: {
        productId?: unknown;
        variantId?: unknown;
        available?: unknown;
      }) => {
        const name =
          items.find(
            (item) =>
              item.productId === entry.productId &&
              (item.variantId ?? null) === (entry.variantId ?? null),
          )?.name ?? "Un producto";
        const available =
          typeof entry.available === "number" ? entry.available : 0;
        return available > 0
          ? `${name}: quedan ${available}.`
          : `${name}: agotado.`;
      },
    )
    .join(" ");
}

type Placed = { orders: Order[] };

/** The cart page: products grouped by store, and the summary column. */
export function CartView() {
  const ready = useCartHydrated();
  const items = useCartStore((state) => state.items);
  const [placed, setPlaced] = useState<Placed | null>(null);

  if (!ready) {
    return <CartSkeleton />;
  }

  if (placed) {
    return <OrderPlaced {...placed} />;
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
              Cada pedido es de una sola tienda. El negocio lo revisa y lo
              confirma.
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
          <CartCheckout groups={groups} items={items} onPlaced={setPlaced} />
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
          <CartLine key={cartLineKey(item)} item={item} />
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
            onChange={(quantity) => setQuantity(cartLineKey(item), quantity)}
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
            onClick={() => removeItem(cartLineKey(item))}
          >
            <Trash2 aria-hidden />
          </Button>
        </div>
      </div>
    </li>
  );
}

/** What the order is for: a retry of the same cart reuses the same key. */
function checkoutSignature(group: CartStoreGroup): string {
  return `${group.storeId}:${group.items
    .map((item) => `${cartLineKey(item)}x${item.quantity}`)
    .join(",")}`;
}

const phonePattern = /^\+?[\d\s()-]{7,30}$/;

/** A required choice between a few options, each a button with its icon. */
function IconChoice<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
  disabled,
}: {
  legend: string;
  name: string;
  options: readonly { value: T; label: string; icon: LucideIcon }[];
  value: T;
  onChange: (value: T) => void;
  disabled: boolean;
}) {
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-2 text-sm font-medium text-brand-ink">
        {legend}
      </legend>
      <div className="grid grid-cols-2 gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            className="flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl border border-brand-line bg-white px-2 py-3 text-center text-sm text-brand-ink transition-colors hover:border-brand/40 has-checked:border-brand has-checked:bg-brand-cream has-checked:text-brand has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            <option.icon aria-hidden="true" className="size-5" />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const fulfillmentOptions = [
  { value: "pickup", label: "Retiro en la tienda", icon: Store },
  { value: "delivery", label: "Entrega a domicilio", icon: Bike },
] as const;

const paymentOptions = [
  { value: "transfer", label: paymentMethodLabels.transfer, icon: Landmark },
  { value: "cash", label: paymentMethodLabels.cash, icon: Banknote },
] as const;

/** Where each store takes transfers, so the buyer knows before ordering. */
function TransferBanks({
  groups,
  stores,
}: {
  groups: CartStoreGroup[];
  stores: CheckoutStores;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-brand-cream p-4 text-sm">
      <p className="font-medium text-brand-ink">Bancos para transferir</p>
      {groups.map((group) => {
        const banks = stores.bySlug.get(group.storeSlug)?.transferBanks ?? [];
        return (
          <div key={group.storeId} className="flex flex-col gap-1">
            {groups.length > 1 ? (
              <p className="text-xs text-muted-foreground">{group.storeName}</p>
            ) : null}
            {banks.length > 0 ? (
              <ul className="flex flex-wrap gap-1.5">
                {banks.map((bank) => (
                  <li
                    key={bank}
                    className="rounded-full border border-brand-line bg-white px-2.5 py-0.5 text-xs font-medium text-brand-ink"
                  >
                    {bank}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">
                Consultá los bancos con la tienda.
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * The cart's products with the order's details under them, and the summary
 * column. A signed-in visitor gives a phone, how they want to receive it and
 * how they will pay (phone and address come prefilled from the profile);
 * otherwise the summary asks them to log in and brings them back. The API
 * takes one store per order, so each store in the cart gets its own order. A
 * store whose order is saved leaves the cart; one that fails stays so the
 * visitor can try again. "Pedir por WhatsApp" saves the order the same way and
 * then opens the store's chat in a new tab.
 */
function CartCheckout({
  groups,
  items,
  onPlaced,
}: {
  groups: CartStoreGroup[];
  items: CartItem[];
  onPlaced: (placed: Placed) => void;
}) {
  const [fulfillment, setFulfillment] = useState<FulfillmentKind>("pickup");
  const { unpriced } = cartTotals(items);
  const stores = useCheckoutStores(groups.map((group) => group.storeSlug));
  const fees =
    fulfillment === "delivery"
      ? groups.flatMap((group) => {
          const store = stores.bySlug.get(group.storeSlug);
          return store && store.deliveryFee > 0
            ? [
                {
                  storeId: group.storeId,
                  storeName: group.storeName,
                  currency: store.currency,
                  amount: store.deliveryFee,
                },
              ]
            : [];
        })
      : [];

  const user = useSessionStore((state) => state.user);
  const status = useSessionStore((state) => state.status);
  const loadSession = useSessionStore((state) => state.loadSession);
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chosenPayment, setPayment] = useState<PaymentMethod>("transfer");
  // One choice for the whole cart, so only what every store takes.
  const known = groups.flatMap((group) => {
    const store = stores.bySlug.get(group.storeSlug);
    return store ? [store] : [];
  });
  const allowed = paymentOptions.filter((option) =>
    known.every((store) =>
      option.value === "cash" ? store.acceptsCash : store.acceptsTransfer,
    ),
  );
  const payment = allowed.some((option) => option.value === chosenPayment)
    ? chosenPayment
    : allowed[0]?.value;
  const keys = useRef(new Map<string, string>());
  const userId = user?.id;

  useEffect(() => {
    if (!userId) {
      return;
    }
    let active = true;
    getProfile()
      .then((profile) => {
        if (!active) {
          return;
        }
        // Whatever the visitor already typed stays.
        setPhone((current) => current || (profile.phone ?? ""));
        setAddress((current) => current || (profile.address ?? ""));
      })
      // Without the profile the fields are just left to fill in.
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    if (useSessionStore.getState().status === "unknown") {
      void loadSession();
    }
  }, [loadSession]);

  /** What is missing to place the order, or null when it is complete. */
  function formProblem(): string | null {
    if (!payment) {
      return "Estas tiendas no comparten un método de pago: pedí a una por vez.";
    }
    if (!phonePattern.test(phone.trim())) {
      return "Escribí un teléfono válido para que la tienda te contacte.";
    }
    if (fulfillment === "delivery" && !address.trim()) {
      return "Escribí la dirección de entrega.";
    }
    return null;
  }

  /** `chat` is the tab opened for WhatsApp while the click still allowed it. */
  async function submit(viaWhatsApp = false, chat: Window | null = null) {
    const contactPhone = phone.trim();
    const deliveryAddress = address.trim();
    const problem = formProblem();
    if (problem) {
      chat?.close();
      setError(problem);
      return;
    }

    setPending(true);
    setError(null);
    const created: Order[] = [];
    const failed: string[] = [];
    let lastProblem: string | null = null;

    for (const group of groups) {
      const signature = checkoutSignature(group);
      let key = keys.current.get(signature);
      if (!key) {
        key = crypto.randomUUID();
        keys.current.set(signature, key);
      }
      try {
        const order = await createOrder(
          {
            storeId: group.storeId,
            items: group.items.map((item) => ({
              productId: item.productId,
              ...(item.variantId ? { variantId: item.variantId } : {}),
              quantity: item.quantity,
            })),
            fulfillment,
            paymentMethod: payment,
            contactPhone,
            ...(fulfillment === "delivery" ? { deliveryAddress } : {}),
            ...(notes.trim() ? { notes: notes.trim() } : {}),
          },
          key,
        );
        created.push(order);
        for (const item of group.items) {
          useCartStore.getState().removeItem(cartLineKey(item));
        }
      } catch (caught) {
        failed.push(group.storeName);
        lastProblem =
          caught instanceof ApiRequestError
            ? (stockProblem(caught, group.items) ??
              caught.serverMessage ??
              caught.message)
            : "No se pudo crear el pedido.";
      }
    }

    setPending(false);
    if (failed.length === 0) {
      useCartStore.getState().clear();
      onPlaced({ orders: created });
      // With several stores there is one chat each, opened from the next screen.
      const [order] = created;
      const url =
        viaWhatsApp && order && created.length === 1
          ? orderWhatsAppUrl(order)
          : null;
      if (!url) {
        chat?.close();
      } else if (chat && !chat.closed) {
        chat.location.replace(url);
      } else {
        // The browser did not allow the new tab.
        window.location.assign(url);
      }
      return;
    }
    chat?.close();
    const done =
      created.length > 0
        ? `Se crearon ${plural(created.length, "pedido", "pedidos")}. `
        : "";
    setError(
      `${done}No se pudo crear el pedido de ${failed.join(", ")}: ${lastProblem}`,
    );
  }

  return (
    <>
      <div className="flex flex-col gap-5">
        {groups.map((group) => (
          <StoreGroup key={group.storeId} group={group} />
        ))}

        {user ? (
          <form
            id="checkout-form"
            aria-labelledby="checkout-details"
            className="flex flex-col gap-5 rounded-3xl border border-brand-line bg-white p-4 sm:p-6"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <h2
              id="checkout-details"
              className="text-lg font-semibold text-brand-ink"
            >
              Datos del pedido
            </h2>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="checkout-phone"
                className="text-sm font-medium text-brand-ink"
              >
                Teléfono de contacto
              </label>
              <Input
                id="checkout-phone"
                type="tel"
                autoComplete="tel"
                value={phone}
                maxLength={30}
                disabled={pending}
                className="h-11 rounded-xl bg-brand-cream"
                onChange={(event) => setPhone(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Pedido a nombre de {user.name}.
              </p>
            </div>

            <IconChoice<FulfillmentKind>
              legend="Recibirlo"
              name="fulfillment"
              options={fulfillmentOptions}
              value={fulfillment}
              onChange={setFulfillment}
              disabled={pending}
            />

            {fulfillment === "delivery" ? (
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="checkout-address"
                  className="text-sm font-medium text-brand-ink"
                >
                  Dirección de entrega
                </label>
                <Input
                  id="checkout-address"
                  value={address}
                  maxLength={500}
                  disabled={pending}
                  className="h-11 rounded-xl bg-brand-cream"
                  onChange={(event) => setAddress(event.target.value)}
                />
              </div>
            ) : null}

            <IconChoice<PaymentMethod>
              legend="Método de pago"
              name="payment"
              options={allowed}
              value={payment ?? "transfer"}
              onChange={setPayment}
              disabled={pending}
            />
            {payment === "transfer" ? (
              <TransferBanks groups={groups} stores={stores} />
            ) : null}

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="checkout-notes"
                className="text-sm font-medium text-brand-ink"
              >
                Notas (opcional)
              </label>
              <Textarea
                id="checkout-notes"
                value={notes}
                maxLength={1000}
                disabled={pending}
                className="min-h-20 rounded-xl bg-brand-cream"
                onChange={(event) => setNotes(event.target.value)}
              />
            </div>
          </form>
        ) : null}
      </div>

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

        {fees.length > 0 ? (
          <ul className="flex flex-col gap-2 text-sm">
            {fees.map((fee) => (
              <li key={fee.storeId} className="flex justify-between gap-4">
                <span className="min-w-0 truncate">
                  Envío{groups.length > 1 ? ` · ${fee.storeName}` : ""}
                </span>
                <span className="tabular-nums">
                  {formatProductPrice(fee.amount, fee.currency)}
                </span>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="flex items-start justify-between gap-4 border-t border-white/15 pt-4">
          <span className="font-semibold text-brand-peach">Total estimado</span>
          <TotalLines
            items={items}
            fees={fees}
            className="text-xl font-semibold"
          />
        </div>

        {unpriced > 0 ? (
          <p className="text-xs text-white/70">
            {unpriced === 1
              ? "1 producto no tiene precio publicado; la tienda te lo confirma."
              : `${unpriced} productos no tienen precio publicado; las tiendas te los confirman.`}
          </p>
        ) : null}

        <p className="text-xs text-white/70">
          La tienda confirma el total final antes de aceptar tu pedido.
        </p>

        {status === "unknown" ? (
          <Skeleton className="h-12 w-full rounded-full bg-white/15" />
        ) : !user ? (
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
        ) : (
          <div className="flex flex-col gap-3">
            <Button
              type="submit"
              form="checkout-form"
              size="lg"
              disabled={pending || stores.loading}
              className="h-12 w-full rounded-full text-base"
            >
              {pending ? "Creando pedido…" : "Crear pedido"}
            </Button>
            <Button
              type="button"
              size="lg"
              disabled={pending || stores.loading}
              className="h-12 w-full rounded-full bg-[#107a4d] text-base text-white hover:bg-[#0c5f3c]"
              onClick={() => {
                const problem = formProblem();
                if (problem) {
                  setError(problem);
                  return;
                }
                // Opened now: after the request the browser would block it. One
                // store only; several get a button each afterwards.
                const chat =
                  groups.length === 1 ? window.open("", "_blank") : null;
                if (chat) {
                  chat.opener = null;
                  chat.document.body.textContent = "Creando tu pedido…";
                }
                void submit(true, chat);
              }}
            >
              <MessageCircle aria-hidden data-icon="inline-start" />
              Pedir por WhatsApp
            </Button>
            <LegalConsentNote
              action="crear el pedido"
              className="text-center text-xs text-white/70 [&_a]:text-white"
            />
            {error ? (
              <p role="alert" className="text-center text-sm text-brand-peach">
                {error}
              </p>
            ) : null}
          </div>
        )}

        <p className="flex items-start gap-2.5 text-xs text-white/70">
          <Handshake aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Coordinás el pago y la entrega directamente con cada tienda.
        </p>
      </aside>
    </>
  );
}

/** Shown once every store's order is saved. */
function OrderPlaced({ orders }: Placed) {
  const unreachable = orders.filter((order) => !orderWhatsAppUrl(order));

  return (
    <div
      role="status"
      className="mx-auto flex max-w-xl flex-col items-center gap-4 rounded-3xl border border-brand-line bg-white px-6 py-14 text-center"
    >
      <span className="flex size-14 items-center justify-center rounded-full bg-brand-cream text-brand">
        <CheckCircle2 aria-hidden="true" className="size-7" />
      </span>
      <h1 className="font-serif text-3xl text-brand-ink sm:text-4xl">
        ¡Pedido creado con éxito!
      </h1>
      <p className="text-sm text-muted-foreground">
        {orders.length === 1
          ? `Enviamos tu pedido a ${orders[0]?.store.name}.`
          : `Enviamos ${orders.length} pedidos: ${orders.map((order) => order.store.name).join(", ")}.`}{" "}
        Cada tienda lo revisa y te responde. Seguí el progreso en Mis pedidos.
      </p>
      {unreachable.length > 0 ? (
        <p className="text-sm text-muted-foreground">
          Sin WhatsApp:{" "}
          {unreachable.map((order) => order.store.name).join(", ")}. El pedido
          ya quedó en Chatel.
        </p>
      ) : null}
      {orders.some((order) => order.store.whatsapp) ? (
        <div className="flex w-full flex-col items-center gap-2 rounded-2xl bg-brand-cream px-4 py-4">
          <p className="text-sm text-brand-ink">
            Para que la tienda lo vea más rápido, enviale tu pedido por
            WhatsApp.
          </p>
          {orders.map((order) => (
            <OrderWhatsAppButton
              key={order.id}
              order={order}
              label={
                orders.length === 1
                  ? "Enviar pedido por WhatsApp"
                  : `Enviar pedido a ${order.store.name} por WhatsApp`
              }
            />
          ))}
        </div>
      ) : null}
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        <Link
          href={myOrdersPath}
          className={buttonVariants({
            size: "lg",
            className: "h-11 rounded-full px-6",
          })}
        >
          Ver mis pedidos
        </Link>
        <Link
          href="/products"
          className={buttonVariants({
            variant: "outline",
            size: "lg",
            className: "h-11 rounded-full px-6",
          })}
        >
          Seguir comprando
        </Link>
      </div>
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
        Agregá productos de una tienda y aparecen aquí.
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
