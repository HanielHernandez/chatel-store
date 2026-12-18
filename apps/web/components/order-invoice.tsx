"use client";

import { ArrowLeft, Check, Printer } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useNotificationEvents } from "@/components/notifications";
import {
  LineImage,
  OrderStatusBadge,
  OrderTotals,
  ReviewProductButton,
  StoreLogo,
} from "@/components/order-parts";
import { OrderWhatsAppButton } from "@/components/order-whatsapp-button";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiRequestError } from "@/lib/api";
import {
  getOrder,
  type Order,
  type OrderStatus,
  orderStatusLabels,
  paymentMethodLabels,
} from "@/lib/orders";
import { formatProductPrice } from "@/lib/products";
import { isCustomerOnly, myOrdersPath } from "@/lib/roles";
import { useSessionStore } from "@/lib/session";
import { cn } from "@/lib/utils";

const dateTime = new Intl.DateTimeFormat("es-NI", {
  dateStyle: "long",
  timeStyle: "short",
});

/** The steps of an order that goes well; the last may be a dead end instead. */
const happyPath: OrderStatus[] = ["pending", "accepted", "ready", "completed"];

function Timeline({ order }: { order: Order }) {
  // The latest time each status was reached.
  const reached = new Map<OrderStatus, string>();
  for (const step of order.statusHistory) {
    reached.set(step.status, step.at);
  }
  const ended = order.status === "rejected" || order.status === "cancelled";
  const steps: OrderStatus[] = ended ? ["pending", order.status] : happyPath;

  return (
    <ol aria-label="Historial del pedido" className="flex flex-col">
      {steps.map((status, index) => {
        const at = reached.get(status);
        const last = index === steps.length - 1;
        return (
          <li key={status} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full border-2 text-white",
                  at
                    ? ended && last
                      ? "border-red-500 bg-red-500"
                      : "border-brand bg-brand"
                    : "border-brand-line bg-white",
                )}
              >
                {at ? <Check aria-hidden className="size-3.5" /> : null}
              </span>
              {last ? null : (
                <span
                  aria-hidden="true"
                  className={cn(
                    "my-1 w-0.5 flex-1",
                    reached.has(steps[index + 1] as OrderStatus)
                      ? "bg-brand"
                      : "bg-brand-line",
                  )}
                />
              )}
            </div>
            <div className={cn("pb-5", last && "pb-0")}>
              <p
                className={cn(
                  "text-sm font-medium",
                  at ? "text-brand-ink" : "text-muted-foreground",
                )}
              >
                {orderStatusLabels[status]}
              </p>
              <p className="text-xs text-muted-foreground">
                {at ? (
                  <time dateTime={at}>{dateTime.format(new Date(at))}</time>
                ) : (
                  "Pendiente"
                )}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Invoice({ order }: { order: Order }) {
  return (
    <article className="overflow-hidden rounded-3xl border border-brand-line bg-white shadow-[0_1px_2px_rgb(38_58_53/0.05)] print:border-0 print:shadow-none">
      <header className="flex flex-wrap items-start gap-4 border-b border-brand-line bg-brand-cream/50 p-6">
        <StoreLogo
          name={order.store.name}
          logoUrl={order.store.logoUrl}
          className="size-14"
        />
        <div className="min-w-0 flex-1">
          <Link
            href={`/stores/${encodeURIComponent(order.store.slug)}`}
            className="font-serif text-2xl text-brand-ink underline-offset-4 hover:underline"
          >
            {order.store.name}
          </Link>
          <address className="mt-1 text-xs not-italic leading-relaxed text-muted-foreground">
            {order.store.address ? <div>{order.store.address}</div> : null}
            <div>
              {[order.store.phone, order.store.email]
                .filter(Boolean)
                .join(" · ")}
            </div>
          </address>
        </div>
        <div className="text-right">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">
            Pedido
          </p>
          <p className="font-mono text-sm font-semibold tabular-nums">
            #{order.id.slice(0, 8).toUpperCase()}
          </p>
          <div className="mt-2 flex justify-end">
            <OrderStatusBadge status={order.status} />
          </div>
        </div>
      </header>

      <dl className="grid gap-4 border-b border-brand-line p-6 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted-foreground">Fecha</dt>
          <dd className="font-medium">
            {dateTime.format(new Date(order.createdAt))}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Contacto</dt>
          <dd className="font-medium">{order.contactName}</dd>
          <dd className="text-muted-foreground">{order.contactPhone}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Entrega</dt>
          <dd className="font-medium">
            {order.fulfillment === "delivery"
              ? "A domicilio"
              : "Retiro en la tienda"}
          </dd>
          {order.deliveryAddress ? (
            <dd className="text-muted-foreground">{order.deliveryAddress}</dd>
          ) : null}
        </div>
        {order.paymentMethod ? (
          <div>
            <dt className="text-xs text-muted-foreground">Método de pago</dt>
            <dd className="font-medium">
              {paymentMethodLabels[order.paymentMethod]}
            </dd>
          </div>
        ) : null}
      </dl>

      <div className="p-6">
        <table className="w-full text-sm">
          <caption className="sr-only">Productos del pedido</caption>
          <thead>
            <tr className="border-b border-brand-line text-left text-xs uppercase tracking-wider text-muted-foreground">
              <th scope="col" className="pb-2 font-medium">
                Producto
              </th>
              <th scope="col" className="pb-2 text-right font-medium">
                Cant.
              </th>
              <th
                scope="col"
                className="hidden pb-2 text-right font-medium sm:table-cell"
              >
                Precio
              </th>
              <th scope="col" className="pb-2 text-right font-medium">
                Importe
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-line">
            {order.items.map((item) => (
              <tr key={`${item.productId ?? item.name}`}>
                <td className="py-3 pr-3">
                  <div className="flex items-center gap-3">
                    <LineImage src={item.imageUrl} className="size-11" />
                    <div className="min-w-0">
                      {item.productId ? (
                        <Link
                          href={`/products/${item.productId}`}
                          className="font-medium text-brand-ink underline-offset-4 hover:underline"
                        >
                          {item.name}
                        </Link>
                      ) : (
                        <span className="font-medium">{item.name}</span>
                      )}
                      {order.status === "completed" && item.productId ? (
                        <div className="mt-1.5 print:hidden">
                          <ReviewProductButton
                            productId={item.productId}
                            productName={item.name}
                          />
                        </div>
                      ) : null}
                    </div>
                  </div>
                </td>
                <td className="py-3 text-right tabular-nums">
                  {item.quantity}
                </td>
                <td className="hidden py-3 text-right tabular-nums sm:table-cell">
                  {formatProductPrice(item.unitPrice, order.currency)}
                </td>
                <td className="py-3 text-right font-medium tabular-nums">
                  {formatProductPrice(item.lineTotal, order.currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <OrderTotals
          order={order}
          forCustomer
          className="mt-4 ml-auto max-w-xs border-t border-brand-line pt-4"
        />

        {order.notes ? (
          <p className="mt-6 rounded-2xl bg-brand-cream/60 p-3 text-sm">
            <span className="text-xs text-muted-foreground">Notas</span>
            <br />
            <span className="whitespace-pre-line">{order.notes}</span>
          </p>
        ) : null}
      </div>

      <section
        aria-labelledby="history-title"
        className="border-t border-brand-line bg-brand-cream/30 p-6"
      >
        <h2 id="history-title" className="mb-4 text-sm font-semibold">
          Historial del pedido
        </h2>
        <Timeline order={order} />
      </section>
    </article>
  );
}

/** One order as an invoice, with when each status was reached. */
export function OrderInvoice({ orderId }: { orderId: string }) {
  const status = useSessionStore((state) => state.status);
  const loadSession = useSessionStore((state) => state.loadSession);
  const role = useSessionStore((state) => state.user?.role);
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Goes up when the store changes this order, to load it again. */
  const [version, setVersion] = useState(0);

  useNotificationEvents((notification) => {
    if (
      (notification.type === "order_status" ||
        notification.type === "order_total") &&
      notification.data.orderId === orderId
    ) {
      setVersion((value) => value + 1);
    }
  });

  useEffect(() => {
    if (useSessionStore.getState().status === "unknown") {
      void loadSession();
    }
  }, [loadSession]);

  useEffect(() => {
    if (status !== "authenticated") {
      return;
    }
    let active = true;
    void version;
    getOrder(orderId)
      .then((result) => {
        if (active) {
          setOrder(result);
        }
      })
      .catch((caught) => {
        if (active) {
          setError(
            caught instanceof ApiRequestError && caught.status === 404
              ? "No encontramos este pedido."
              : caught instanceof Error
                ? caught.message
                : "No se pudo cargar el pedido.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [orderId, status, version]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={myOrdersPath}
          className={buttonVariants({
            variant: "ghost",
            className: "-ml-3 rounded-full",
          })}
        >
          <ArrowLeft aria-hidden data-icon="inline-start" />
          Mis pedidos
        </Link>
        {order && order.status === "pending" && isCustomerOnly(role) ? (
          <OrderWhatsAppButton order={order} className="ml-auto h-9 px-4" />
        ) : null}
        {order ? (
          <Button
            type="button"
            variant="outline"
            className="rounded-full"
            onClick={() => window.print()}
          >
            <Printer aria-hidden data-icon="inline-start" />
            Imprimir
          </Button>
        ) : null}
      </div>

      {status === "anonymous" ? (
        <p className="rounded-3xl border border-dashed border-brand-line p-10 text-center text-sm text-muted-foreground">
          Ingresá para ver este pedido.{" "}
          <Link
            href={`/login?callbackURL=/orders/${encodeURIComponent(orderId)}`}
            className="font-medium text-brand underline underline-offset-4"
          >
            Ingresar
          </Link>
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {!order && !error && status !== "anonymous" ? (
        <Skeleton className="h-96 w-full rounded-3xl" />
      ) : null}
      {order ? <Invoice order={order} /> : null}
    </div>
  );
}
