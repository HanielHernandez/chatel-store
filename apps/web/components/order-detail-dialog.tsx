"use client";

import {
  Bike,
  Check,
  CreditCard,
  Mail,
  MapPin,
  NotebookText,
  Phone,
  Store,
  User,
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

const dateTime = new Intl.DateTimeFormat("es-NI", {
  dateStyle: "long",
  timeStyle: "short",
});

const moveLabel: Partial<Record<OrderStatus, string>> = {
  accepted: "Aceptar",
  rejected: "Rechazar",
  ready: "Marcar listo",
  completed: "Completar",
};

function Field({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex gap-2.5">
      <span
        aria-hidden="true"
        className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-cream text-brand [&_svg]:size-3.5"
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="break-words text-sm text-brand-ink">{children}</dd>
      </div>
    </div>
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
  const phoneHref = order
    ? `tel:${order.contactPhone.replace(/[^\d+]/g, "")}`
    : "";

  return (
    <Dialog
      open={order !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        {order ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex flex-wrap items-center gap-2">
                Pedido #{order.id.slice(0, 6)}
                <OrderStatusBadge status={order.status} />
              </DialogTitle>
              <DialogDescription>
                Recibido el {dateTime.format(new Date(order.createdAt))}
                {order.archivedAt
                  ? ` · Archivado el ${dateTime.format(new Date(order.archivedAt))}`
                  : ""}
              </DialogDescription>
            </DialogHeader>

            <section aria-label="Cliente y entrega">
              <dl className="grid gap-3 rounded-2xl bg-brand-cream/60 p-3.5 sm:grid-cols-2">
                <Field icon={<User />} label="Cliente">
                  {order.contactName}
                </Field>
                <Field icon={<Phone />} label="Teléfono">
                  <a
                    href={phoneHref}
                    className="font-medium underline-offset-2 hover:underline"
                  >
                    {order.contactPhone}
                  </a>
                </Field>
                <Field icon={<Mail />} label="Correo">
                  {order.customerEmail ? (
                    <a
                      href={`mailto:${order.customerEmail}`}
                      className="underline-offset-2 hover:underline"
                    >
                      {order.customerEmail}
                    </a>
                  ) : (
                    <span className="text-muted-foreground">
                      {order.source === "whatsapp"
                        ? "Pedido por WhatsApp"
                        : "Sin correo"}
                    </span>
                  )}
                </Field>
                <Field
                  icon={order.fulfillment === "delivery" ? <Bike /> : <Store />}
                  label="Entrega"
                >
                  {order.fulfillment === "delivery"
                    ? "A domicilio"
                    : "Retiro en tienda"}
                </Field>
                {order.fulfillment === "delivery" ? (
                  <div className="sm:col-span-2">
                    <Field icon={<MapPin />} label="Dirección de entrega">
                      {order.deliveryAddress ?? (
                        <span className="text-muted-foreground">
                          Sin dirección
                        </span>
                      )}
                    </Field>
                  </div>
                ) : null}
                <Field icon={<CreditCard />} label="Método de pago">
                  {order.paymentMethod ? (
                    paymentMethodLabels[order.paymentMethod]
                  ) : (
                    <span className="text-muted-foreground">No indicado</span>
                  )}
                </Field>
                {order.notes ? (
                  <div className="sm:col-span-2">
                    <Field icon={<NotebookText />} label="Notas del cliente">
                      <span className="whitespace-pre-line">{order.notes}</span>
                    </Field>
                  </div>
                ) : null}
              </dl>
            </section>

            <section aria-label="Productos">
              <h3 className="mb-1.5 text-sm font-semibold text-brand-ink">
                Productos (
                {order.items.reduce((sum, item) => sum + item.quantity, 0)})
              </h3>
              <ul className="divide-y divide-brand-line rounded-2xl border border-brand-line">
                {order.items.map((item) => (
                  <li
                    key={`${item.productId ?? item.name}-${item.variantId ?? ""}`}
                    className="flex items-center gap-3 p-2.5"
                  >
                    <LineImage src={item.imageUrl} className="size-12" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium leading-snug text-brand-ink">
                        {item.name}
                      </p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {item.quantity} ×{" "}
                        {formatProductPrice(item.unitPrice, order.currency)}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">
                      {formatProductPrice(item.lineTotal, order.currency)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            <OrderTotals order={order} />

            <section aria-label="Historial del pedido">
              <h3 className="mb-1.5 text-sm font-semibold text-brand-ink">
                Historial
              </h3>
              <ol className="flex flex-col gap-1 text-sm">
                {order.statusHistory.map((step) => (
                  <li
                    key={`${step.status}-${step.at}`}
                    className="flex justify-between gap-3"
                  >
                    <span>{orderStatusLabels[step.status]}</span>
                    <time
                      dateTime={step.at}
                      className="text-muted-foreground tabular-nums"
                    >
                      {dateTime.format(new Date(step.at))}
                    </time>
                  </li>
                ))}
              </ol>
            </section>

            {moves.length > 0 && onMove ? (
              <div className="flex flex-wrap justify-end gap-2 border-t border-brand-line pt-3">
                {moves.map((status) => (
                  <Button
                    key={status}
                    type="button"
                    variant={status === "rejected" ? "outline" : "default"}
                    disabled={busy}
                    className={cn(
                      "h-10 flex-1 rounded-full sm:flex-none",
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
