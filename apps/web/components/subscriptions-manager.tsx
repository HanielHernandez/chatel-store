"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import {
  type Column,
  DataTable,
  Pagination,
} from "@/components/dashboard/data-table";
import {
  allValue,
  FilterPills,
  FilterSelect,
  SearchField,
  Toolbar,
} from "@/components/dashboard/filters";
import { PageHeader } from "@/components/dashboard/page-header";
import {
  useDebounced,
  usePagedList,
} from "@/components/dashboard/use-paged-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatMoney } from "@/lib/plans";
import {
  daysUntil,
  formatDate,
  listPayments,
  listSubscriptions,
  type OwnerSubscription,
  registerPayment,
  type SubscriptionPayment,
  type SubscriptionStatus,
  subscriptionStatusLabels,
} from "@/lib/subscriptions";

const pageSize = 20;

type StatusFilter = SubscriptionStatus | typeof allValue;

const statusOptions: { value: StatusFilter; label: string }[] = [
  { value: allValue, label: "Todos" },
  { value: "EXPIRING", label: "Vencen pronto" },
  { value: "EXPIRED", label: "Vencidos" },
  { value: "CURRENT", label: "Al día" },
  { value: "NONE", label: "Sin plan" },
];

const statusStyles: Record<SubscriptionStatus, string> = {
  CURRENT: "border-emerald-200 bg-emerald-50 text-emerald-800",
  EXPIRING: "border-amber-200 bg-amber-50 text-amber-800",
  EXPIRED: "border-red-200 bg-red-50 text-red-800",
  NONE: "border-zinc-200 bg-zinc-50 text-zinc-700",
};

const monthOptions = [1, 2, 3, 6, 12].map((months) => ({
  value: String(months),
  label: months === 1 ? "1 mes" : `${months} meses`,
}));

function relative(paidUntil: string): string {
  const days = daysUntil(paidUntil);
  if (days < 0) {
    return `hace ${-days} ${days === -1 ? "día" : "días"}`;
  }
  if (days === 0) {
    return "hoy";
  }
  return `en ${days} ${days === 1 ? "día" : "días"}`;
}

/**
 * Store owners and when their plan ends, for admins. Payments are bank
 * transfers, so an admin registers each one here: it extends the plan and
 * reactivates stores suspended because it expired.
 */
export function SubscriptionsManager() {
  const [status, setStatus] = useState<StatusFilter>(allValue);
  const [search, setSearch] = useState("");
  const query = useDebounced(search.trim());
  const [page, setPage] = useState(1);
  const [paying, setPaying] = useState<OwnerSubscription | null>(null);

  // A new search starts from the first page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the query changes.
  useEffect(() => {
    setPage(1);
  }, [query]);

  const load = useCallback(
    (nextPage: number) =>
      listSubscriptions({
        page: nextPage,
        pageSize,
        status: status === allValue ? undefined : status,
        q: query || undefined,
      }),
    [status, query],
  );
  const { result, loading, error, reload } = usePagedList(
    load,
    page,
    "No se pudieron cargar las suscripciones.",
  );

  const columns: Column<OwnerSubscription>[] = [
    {
      id: "owner",
      header: "Dueño",
      cell: (row) => (
        <div className="min-w-0">
          <p className="max-w-64 truncate font-medium text-brand-ink">
            {row.owner.email}
          </p>
          {row.stores.length > 0 ? (
            <p className="max-w-64 truncate text-xs text-muted-foreground">
              {row.stores
                .map((store) =>
                  store.status === "SUSPENDED"
                    ? `${store.name} (suspendida)`
                    : store.status === "DRAFT"
                      ? `${store.name} (borrador)`
                      : store.name,
                )
                .join(", ")}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">Sin tienda</p>
          )}
        </div>
      ),
    },
    {
      id: "plan",
      header: "Plan",
      cell: (row) =>
        row.plan ? (
          <div>
            <p className="font-medium text-brand-ink">{row.plan.name}</p>
            {row.price !== null && row.currency ? (
              <p className="text-xs text-muted-foreground">
                {formatMoney(row.price, row.currency)}/mes
              </p>
            ) : null}
          </div>
        ) : (
          <span className="text-sm text-muted-foreground">—</span>
        ),
    },
    {
      id: "paidUntil",
      header: "Vence",
      cell: (row) =>
        row.paidUntil ? (
          <div>
            <p className="text-brand-ink">{formatDate(row.paidUntil)}</p>
            <p className="text-xs text-muted-foreground">
              {relative(row.paidUntil)}
            </p>
          </div>
        ) : (
          <span className="text-sm text-muted-foreground">—</span>
        ),
    },
    {
      id: "status",
      header: "Estado",
      cell: (row) => (
        <Badge variant="outline" className={statusStyles[row.status]}>
          {subscriptionStatusLabels[row.status]}
        </Badge>
      ),
    },
    {
      id: "actions",
      header: "Acciones",
      hideHeader: true,
      className: "text-right",
      cell: (row) => (
        <Button
          variant="outline"
          className="h-9 rounded-full px-4"
          onClick={() => setPaying(row)}
        >
          Registrar pago
        </Button>
      ),
    },
  ];

  return (
    <section className="space-y-6">
      <PageHeader
        title="Suscripciones"
        description="Cuándo vence el plan de cada dueño. Le avisamos por correo 7 días y 1 día antes; si vence sin pago, sus tiendas se suspenden solas (sin borrar nada). Al registrar una transferencia, el plan se extiende y las tiendas vuelven a estar visibles."
      />
      <div className="space-y-4">
        <Toolbar>
          <FilterPills
            label="Estado"
            value={status}
            options={statusOptions}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
          />
          <SearchField
            label="Buscar por correo o tienda"
            value={search}
            onChange={setSearch}
          />
        </Toolbar>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DataTable
          label="Suscripciones"
          columns={columns}
          rows={result?.items ?? null}
          rowKey={(row) => row.owner.id}
          loading={loading && !error}
          empty="No hay dueños con este filtro."
        />
        {result ? (
          <Pagination
            page={page}
            pageSize={pageSize}
            total={result.total}
            noun={{ one: "dueño", many: "dueños" }}
            disabled={loading}
            onPage={setPage}
          />
        ) : null}
      </div>
      <RegisterPaymentDialog
        subscription={paying}
        onClose={() => setPaying(null)}
        onPaid={reload}
      />
    </section>
  );
}

function RegisterPaymentDialog({
  subscription,
  onClose,
  onPaid,
}: {
  subscription: OwnerSubscription | null;
  onClose: () => void;
  onPaid: () => void;
}) {
  const [months, setMonths] = useState("1");
  const [amount, setAmount] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [payments, setPayments] = useState<SubscriptionPayment[] | null>(null);

  const ownerId = subscription?.owner.id ?? null;
  const price = subscription?.price ?? null;

  // Fresh form and history for each owner.
  useEffect(() => {
    setMonths("1");
    setAmount(price !== null ? String(price) : "");
    setPaymentReference("");
    setNote("");
    setError(null);
    setDone(null);
    setPayments(null);
    if (!ownerId) {
      return;
    }
    let active = true;
    listPayments(ownerId)
      .then((items) => {
        if (active) {
          setPayments(items);
        }
      })
      .catch(() => {
        if (active) {
          setPayments([]);
        }
      });
    return () => {
      active = false;
    };
  }, [ownerId, price]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!subscription) {
      return;
    }
    setError(null);
    setPending(true);
    try {
      const parsed = Number(amount);
      const result = await registerPayment(subscription.owner.id, {
        months: Number(months),
        amount:
          amount.trim() !== "" && Number.isFinite(parsed) ? parsed : undefined,
        paymentReference: paymentReference.trim(),
        note: note.trim() || undefined,
      });
      setDone(
        `Listo. El plan ahora vence el ${formatDate(result.paidUntil)}.${
          result.reactivated.length > 0
            ? ` Reactivamos ${result.reactivated.join(", ")}.`
            : ""
        } Le enviamos un correo de confirmación.`,
      );
      setPayments((current) => [result.payment, ...(current ?? [])]);
      onPaid();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo registrar el pago.",
      );
    } finally {
      setPending(false);
    }
  }

  const currency = subscription?.currency ?? "NIO";

  return (
    <Dialog
      open={subscription !== null}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Registrar pago</DialogTitle>
          <DialogDescription>
            {subscription?.owner.email}
            {subscription?.paidUntil
              ? subscription.status === "EXPIRED"
                ? ` · venció el ${formatDate(subscription.paidUntil)}. Los meses cuentan desde hoy.`
                : ` · vence el ${formatDate(subscription.paidUntil)}. Los meses se suman a esa fecha.`
              : " · sin plan: se le asigna el plan predeterminado y los meses cuentan desde hoy."}
          </DialogDescription>
        </DialogHeader>
        {done ? (
          <p role="status" className="mt-6 text-sm text-brand-ink">
            {done}
          </p>
        ) : (
          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="payment-months">Meses pagados</Label>
                <FilterSelect
                  label="Meses pagados"
                  value={months}
                  options={monthOptions}
                  onChange={(value) => {
                    setMonths(value);
                    if (price !== null) {
                      setAmount(String(price * Number(value)));
                    }
                  }}
                  className="h-12 rounded-xl bg-brand-cream sm:w-full"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="payment-amount">
                  Monto ({currency === "USD" ? "US$" : "C$"})
                </Label>
                <Input
                  id="payment-amount"
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  className="h-12 rounded-xl bg-brand-cream"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="payment-reference">
                ID del comprobante de pago
              </Label>
              <Input
                id="payment-reference"
                required
                maxLength={100}
                placeholder="Ej.: número de la transferencia"
                value={paymentReference}
                onChange={(event) => setPaymentReference(event.target.value)}
                className="h-12 rounded-xl bg-brand-cream"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="payment-note">Nota (opcional)</Label>
              <Input
                id="payment-note"
                maxLength={300}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                className="h-12 rounded-xl bg-brand-cream"
              />
            </div>
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <Button
              type="submit"
              disabled={pending}
              className="h-12 rounded-full px-6"
            >
              {pending ? "Guardando…" : "Registrar pago"}
            </Button>
          </form>
        )}
        <div className="mt-6 space-y-2">
          <h3 className="text-sm font-semibold text-brand-ink">
            Pagos anteriores
          </h3>
          {payments === null ? (
            <p className="text-sm text-muted-foreground">Cargando…</p>
          ) : payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Todavía no hay pagos registrados.
            </p>
          ) : (
            <ul className="divide-y divide-brand-line rounded-xl border border-brand-line text-sm">
              {payments.map((payment) => (
                <li
                  key={payment.id}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-3 py-2"
                >
                  <span className="font-medium text-brand-ink">
                    {formatMoney(payment.amount, payment.currency)} ·{" "}
                    {payment.months === 1 ? "1 mes" : `${payment.months} meses`}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {formatDate(payment.periodStart)} →{" "}
                    {formatDate(payment.periodEnd)}
                  </span>
                  <span className="w-full truncate font-mono text-xs text-muted-foreground">
                    {payment.paymentReference ?? "Sin comprobante"}
                    {payment.note ? ` · ${payment.note}` : ""}
                    {payment.recordedBy ? ` · ${payment.recordedBy}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
