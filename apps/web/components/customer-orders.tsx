"use client";

import { ChevronLeft, ChevronRight, FileText, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useNotificationEvents } from "@/components/notifications";
import {
  LineImage,
  OrderStatusBadge,
  ReviewProductButton,
  StoreLogo,
} from "@/components/order-parts";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  cancelOrder,
  listMyOrders,
  type Order,
  type OrderPage,
  paymentMethodLabels,
} from "@/lib/orders";
import { formatProductPrice } from "@/lib/products";

const pageSize = 10;
const dateFormat = new Intl.DateTimeFormat("es-NI", {
  dateStyle: "medium",
  timeStyle: "short",
});

function messageFrom(caught: unknown, fallback: string) {
  return caught instanceof Error ? caught.message : fallback;
}

function OrderCard({
  order,
  onCancelled,
}: {
  order: Order;
  onCancelled: (order: Order) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setPending(true);
    setError(null);
    try {
      onCancelled(await cancelOrder(order.id));
    } catch (caught) {
      setError(messageFrom(caught, "No se pudo cancelar el pedido."));
    } finally {
      setPending(false);
    }
  }

  return (
    <li className="flex flex-col overflow-hidden rounded-3xl border border-brand-line bg-white shadow-[0_1px_2px_rgb(38_58_53/0.05)] transition-shadow duration-200 hover:shadow-[0_8px_24px_rgb(38_58_53/0.08)]">
      <header className="flex items-center gap-3 border-b border-brand-line bg-brand-cream/50 px-5 py-4">
        <StoreLogo name={order.store.name} logoUrl={order.store.logoUrl} />
        <div className="min-w-0 flex-1">
          <Link
            href={`/stores/${encodeURIComponent(order.store.slug)}`}
            className="block truncate font-semibold text-brand-ink underline-offset-4 hover:underline"
          >
            {order.store.name}
          </Link>
          <p className="text-xs text-muted-foreground">
            <time dateTime={order.createdAt}>
              {dateFormat.format(new Date(order.createdAt))}
            </time>
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">Pedido #{order.id.slice(0, 8)}</span>
          </p>
        </div>
        <OrderStatusBadge status={order.status} />
      </header>

      <ul className="flex flex-col divide-y divide-brand-line px-5">
        {order.items.map((item) => (
          <li
            key={`${item.productId ?? item.name}`}
            className="flex items-center gap-3 py-3.5"
          >
            <LineImage src={item.imageUrl} />
            <div className="min-w-0 flex-1">
              {item.productId ? (
                <Link
                  href={`/products/${item.productId}`}
                  className="line-clamp-2 text-sm font-medium text-brand-ink underline-offset-4 hover:underline"
                >
                  {item.name}
                </Link>
              ) : (
                <p className="line-clamp-2 text-sm font-medium text-brand-ink">
                  {item.name}
                </p>
              )}
              <p className="text-xs text-muted-foreground tabular-nums">
                {item.quantity} ×{" "}
                {formatProductPrice(item.unitPrice, order.currency)}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <span className="text-sm font-medium tabular-nums">
                {formatProductPrice(item.lineTotal, order.currency)}
              </span>
              {order.status === "completed" && item.productId ? (
                <ReviewProductButton
                  productId={item.productId}
                  productName={item.name}
                />
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      <footer className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-brand-line px-5 py-4">
        <div className="flex flex-col">
          <span className="text-xs text-muted-foreground">
            {order.fulfillment === "delivery"
              ? "Entrega a domicilio"
              : "Retiro en la tienda"}
            {order.paymentMethod
              ? ` · ${paymentMethodLabels[order.paymentMethod]}`
              : ""}
          </span>
          <span className="text-lg font-semibold text-brand tabular-nums">
            {formatProductPrice(order.total, order.currency)}
          </span>
          {order.status === "pending" ? (
            <span className="text-xs text-muted-foreground">
              Total por confirmar
            </span>
          ) : order.deliveryFee > 0 ? (
            <span className="text-xs text-muted-foreground">
              Incluye envío de{" "}
              {formatProductPrice(order.deliveryFee, order.currency)}
            </span>
          ) : null}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {order.status === "pending" ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              className="h-9 rounded-full px-4"
              onClick={() => void cancel()}
            >
              {pending ? "Cancelando…" : "Cancelar pedido"}
            </Button>
          ) : null}
          <Link
            href={`/orders/${order.id}`}
            className={buttonVariants({
              size: "sm",
              className: "h-9 rounded-full px-4",
            })}
          >
            <FileText aria-hidden data-icon="inline-start" />
            Ver detalle
          </Link>
        </div>
        {error ? (
          <p role="alert" className="basis-full text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </footer>
    </li>
  );
}

/** The customer's own orders, newest first, with how far each has got. */
export function CustomerOrders() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<OrderPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Goes up when a store changes one of these orders, to load them again. */
  const [version, setVersion] = useState(0);

  useNotificationEvents((notification) => {
    if (
      notification.type === "order_status" ||
      notification.type === "order_total"
    ) {
      setVersion((value) => value + 1);
    }
  });

  useEffect(() => {
    let active = true;
    void version;
    listMyOrders(page, pageSize)
      .then((result) => {
        if (active) {
          setData(result);
          setError(null);
        }
      })
      .catch((caught) => {
        if (active) {
          setError(messageFrom(caught, "No se pudieron cargar tus pedidos."));
        }
      });
    return () => {
      active = false;
    };
  }, [page, version]);

  const replace = useCallback((next: Order) => {
    setData((current) =>
      current
        ? {
            ...current,
            items: current.items.map((item) =>
              item.id === next.id ? next : item,
            ),
          }
        : current,
    );
  }, []);

  const pages = data ? Math.max(1, Math.ceil(data.total / pageSize)) : 1;

  return (
    <section className="space-y-6">
      <div data-tour="my-orders">
        <h1 className="font-serif text-4xl">Mis pedidos</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          El historial de los pedidos que hiciste en Chatel y cómo van.
        </p>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {data === null && !error ? (
        <Skeleton className="h-48 w-full rounded-3xl" />
      ) : null}

      {data && data.items.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-3xl border border-dashed border-brand-line px-6 py-12 text-center">
          <ShoppingBag aria-hidden="true" className="size-8 text-brand" />
          <p className="text-sm text-muted-foreground">
            Todavía no hiciste pedidos.
          </p>
          <Link
            href="/"
            className={buttonVariants({ className: "rounded-full" })}
          >
            Explorar tiendas
          </Link>
        </div>
      ) : null}

      {data && data.items.length > 0 ? (
        <>
          <ul className="flex flex-col gap-5">
            {data.items.map((order) => (
              <OrderCard key={order.id} order={order} onCancelled={replace} />
            ))}
          </ul>
          {pages > 1 ? (
            <nav
              aria-label="Páginas de pedidos"
              className="flex items-center justify-between gap-3"
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((value) => value - 1)}
              >
                <ChevronLeft aria-hidden data-icon="inline-start" />
                Anterior
              </Button>
              <span className="text-sm text-muted-foreground tabular-nums">
                Página {page} de {pages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= pages}
                onClick={() => setPage((value) => value + 1)}
              >
                Siguiente
                <ChevronRight aria-hidden data-icon="inline-end" />
              </Button>
            </nav>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
