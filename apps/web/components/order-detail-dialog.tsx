"use client";

import {
  Bike,
  Check,
  CreditCard,
  Mail,
  MapPin,
  MessageCircle,
  NotebookText,
  Phone,
  Store,
  X,
} from "lucide-react";
import type { ReactNode } from "react";
import {
  LineImage,
  OrderStatusBadge,
  OrderTotals,
} from "@/components/order-parts";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  type Order,
  type OrderStatus,
  orderStatusLabels,
  paymentMethodLabels,
  storeOrderMoves,
} from "@/lib/orders";
import { formatProductPrice } from "@/lib/products";
import { cn } from "@/lib/utils";
import { whatsappNumber } from "@/lib/whatsapp";

const dateTime = new Intl.DateTimeFormat("es-NI", {
  dateStyle: "medium",
  timeStyle: "short",
});

const moveLabel: Partial<Record<OrderStatus, string>> = {
  accepted: "Aceptar pedido",
  rejected: "Rechazar",
  ready: "Marcar listo",
  completed: "Completar",
};

/** A titled block of the dialog. */
function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="space-y-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {title}
        </h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** One labelled fact with an icon, so it reads without relying on position. */
function Fact({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <span
        aria-hidden="true"
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-cream text-brand ring-1 ring-brand-line [&_svg]:size-4"
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="break-words text-sm font-medium text-brand-ink">
          {children}
        </dd>
      </div>
    </div>
  );
}

/** A 44px tap target that opens a call, chat or email. */
function ContactLink({
  href,
  icon,
  children,
  external = false,
}: {
  href: string;
  icon: ReactNode;
  children: ReactNode;
  external?: boolean;
}) {
  return (
    <a
      href={href}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full border border-brand-line bg-white px-4 text-sm font-medium text-brand-ink outline-none transition-colors hover:bg-brand-cream focus-visible:ring-3 focus-visible:ring-ring/50 [&_svg]:size-4 [&_svg]:text-brand"
    >
      {icon}
      {children}
    </a>
  );
}

/** The steps the order went through, newest last, each with its own time. */
function History({ order }: { order: Order }) {
  return (
    <ol className="flex flex-col">
      {order.statusHistory.map((step, index) => {
        const last = index === order.statusHistory.length - 1;
        const failed =
          step.status === "rejected" || step.status === "cancelled";
        return (
          <li key={`${step.status}-${step.at}`} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                aria-hidden="true"
                className={cn(
                  "mt-1 flex size-5 shrink-0 items-center justify-center rounded-full text-white",
                  failed ? "bg-red-500" : "bg-brand",
                  !last && "opacity-60",
                )}
              >
                {failed ? (
                  <X className="size-3" />
                ) : (
                  <Check className="size-3" />
                )}
              </span>
              {last ? null : (
                <span
                  aria-hidden="true"
                  className="w-px flex-1 bg-brand-line"
                />
              )}
            </div>
            <div
              className={cn(
                "flex min-w-0 flex-1 items-baseline justify-between gap-3 pb-3 text-sm",
                last && "pb-0",
              )}
            >
              <span
                className={cn(
                  last ? "font-semibold text-brand-ink" : "text-brand-ink/80",
                )}
              >
                {orderStatusLabels[step.status]}
              </span>
              <time
                dateTime={step.at}
                className="shrink-0 text-xs text-muted-foreground tabular-nums"
              >
                {dateTime.format(new Date(step.at))}
              </time>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Everything about one order, for the store: client, delivery, payment, lines, totals and history. */
export function OrderDetailDialog({
  order,
  busy = false,
  onClose,
  onMove,
}: {
  order: Order | null;
  busy?: boolean;
  onClose: () => void;
  /** Moves the order to a status; the board closes this dialog first. */
  onMove?: (order: Order, status: OrderStatus) => void;
}) {
  const moves = order && onMove ? storeOrderMoves[order.status] : [];
  const chat = order ? whatsappNumber(order.contactPhone) : null;
  const units = order
    ? order.items.reduce((sum, item) => sum + item.quantity, 0)
    : 0;

  return (
    <Dialog
      open={order !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className={cn(
          // From tablet up: a centered dialog with two columns.
          "flex flex-col gap-0 overflow-hidden p-0 md:max-h-[88dvh] md:w-[min(100%-2rem,56rem)]",
          // On a phone: full screen, one column.
          "max-md:inset-0 max-md:h-dvh max-md:max-h-none max-md:w-full max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none max-md:border-0",
        )}
      >
        {order ? (
          <>
            <DialogHeader className="space-y-1.5 border-b border-brand-line bg-brand-cream/60 px-5 pt-5 pb-4 pr-14">
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle className="text-xl">
                  Pedido #{order.id.slice(0, 6)}
                </DialogTitle>
                <OrderStatusBadge status={order.status} />
              </div>
              <DialogDescription>
                {dateTime.format(new Date(order.createdAt))} · {units}{" "}
                {units === 1 ? "unidad" : "unidades"}
              </DialogDescription>
              <p className="flex items-baseline justify-between gap-3 pt-1">
                <span className="text-xs text-muted-foreground">
                  {order.status === "pending" ? "Total por confirmar" : "Total"}
                </span>
                <span className="text-2xl font-semibold text-brand tabular-nums">
                  {formatProductPrice(order.total, order.currency)}
                </span>
              </p>
            </DialogHeader>

            <div className="flex-1 overflow-y-auto overscroll-y-contain md:grid md:min-h-0 md:grid-cols-2 md:overflow-hidden">
              <div className="space-y-6 px-5 py-5 md:overflow-y-auto md:overscroll-y-contain">
                <Section title="Cliente">
                  <p className="text-base font-semibold text-brand-ink">
                    {order.contactName}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <ContactLink
                      href={`tel:${order.contactPhone.replace(/[^\d+]/g, "")}`}
                      icon={<Phone aria-hidden />}
                    >
                      Llamar
                    </ContactLink>
                    {chat ? (
                      <ContactLink
                        href={`https://wa.me/${chat}`}
                        icon={<MessageCircle aria-hidden />}
                        external
                      >
                        WhatsApp
                      </ContactLink>
                    ) : null}
                  </div>
                  <dl className="space-y-3 pt-1">
                    <Fact icon={<Phone />} label="Teléfono">
                      <span className="tabular-nums">{order.contactPhone}</span>
                    </Fact>
                    <Fact icon={<Mail />} label="Correo">
                      {order.customerEmail ? (
                        <a
                          href={`mailto:${order.customerEmail}`}
                          className="underline-offset-2 hover:underline"
                        >
                          {order.customerEmail}
                        </a>
                      ) : (
                        <span className="font-normal text-muted-foreground">
                          Sin correo
                        </span>
                      )}
                    </Fact>
                  </dl>
                </Section>

                <Section title="Entrega y pago">
                  <dl className="space-y-3">
                    <Fact
                      icon={
                        order.fulfillment === "delivery" ? <Bike /> : <Store />
                      }
                      label="Entrega"
                    >
                      {order.fulfillment === "delivery"
                        ? "A domicilio"
                        : "Retiro en tienda"}
                    </Fact>
                    {order.fulfillment === "delivery" ? (
                      <Fact icon={<MapPin />} label="Dirección">
                        {order.deliveryAddress ? (
                          <>
                            <span className="block">
                              {order.deliveryAddress}
                            </span>
                            <a
                              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.deliveryAddress)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-0.5 inline-block text-xs font-medium text-brand underline-offset-2 hover:underline"
                            >
                              Ver en el mapa
                            </a>
                          </>
                        ) : (
                          <span className="font-normal text-muted-foreground">
                            Sin dirección
                          </span>
                        )}
                      </Fact>
                    ) : null}
                    <Fact icon={<CreditCard />} label="Método de pago">
                      {order.paymentMethod ? (
                        paymentMethodLabels[order.paymentMethod]
                      ) : (
                        <span className="font-normal text-muted-foreground">
                          No indicado
                        </span>
                      )}
                    </Fact>
                  </dl>
                </Section>

                {order.notes ? (
                  <div className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-3.5">
                    <NotebookText
                      aria-hidden
                      className="mt-0.5 size-4 shrink-0 text-amber-700"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-amber-900">
                        Nota del cliente
                      </p>
                      <p className="whitespace-pre-line break-words text-sm text-amber-950">
                        {order.notes}
                      </p>
                    </div>
                  </div>
                ) : null}

                <Section title="Historial">
                  <History order={order} />
                </Section>
              </div>

              <div className="space-y-6 border-t border-brand-line bg-brand-cream/30 px-5 py-5 md:overflow-y-auto md:overscroll-y-contain md:border-t-0 md:border-l">
                <Section
                  title="Productos"
                  aside={
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {units} {units === 1 ? "unidad" : "unidades"}
                    </span>
                  }
                >
                  <ul className="divide-y divide-brand-line overflow-hidden rounded-2xl border border-brand-line bg-white">
                    {order.items.map((item) => (
                      <li
                        key={`${item.productId ?? item.name}-${item.variantId ?? ""}`}
                        className="flex items-center gap-3 p-3"
                      >
                        <LineImage src={item.imageUrl} className="size-14" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium leading-snug text-brand-ink">
                            {item.name}
                          </p>
                          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                            <span className="rounded-full bg-brand-cream px-1.5 py-0.5 font-semibold text-brand-ink">
                              ×{item.quantity}
                            </span>{" "}
                            {formatProductPrice(item.unitPrice, order.currency)}{" "}
                            c/u
                          </p>
                        </div>
                        <span className="shrink-0 text-sm font-semibold text-brand-ink tabular-nums">
                          {formatProductPrice(item.lineTotal, order.currency)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <OrderTotals
                    order={order}
                    className="rounded-2xl bg-brand-cream/60 p-3.5"
                  />
                </Section>
              </div>
            </div>

            {moves.length > 0 && onMove ? (
              <div className="flex gap-2 border-t border-brand-line bg-background px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
                {[...moves].reverse().map((status) => (
                  <Button
                    key={status}
                    type="button"
                    variant={status === "rejected" ? "outline" : "default"}
                    disabled={busy}
                    className={cn(
                      "h-11 flex-1 rounded-full text-sm",
                      status === "rejected" &&
                        "border-red-200 text-red-700 hover:bg-red-50",
                    )}
                    onClick={() => onMove(order, status)}
                  >
                    {status === "rejected" ? (
                      <X aria-hidden data-icon="inline-start" />
                    ) : (
                      <Check aria-hidden data-icon="inline-start" />
                    )}
                    {moveLabel[status]}
                  </Button>
                ))}
              </div>
            ) : null}
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
