"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/dashboard/page-header";
import { UsageBar, useStoreUsage } from "@/components/plan-usage";
import { buttonVariants } from "@/components/ui/button";
import { listMyStores, type StoreRecord } from "@/lib/catalog";
import { formatBytes, formatMoney } from "@/lib/plans";
import { daysUntil, formatDate } from "@/lib/subscriptions";
import { cn } from "@/lib/utils";

const cardBox =
  "rounded-3xl border border-brand-line bg-white px-5 py-6 shadow-[0_10px_30px_rgba(38,58,53,0.06)] sm:px-7";
const card = cn("space-y-5", cardBox);

/**
 * When the paid time ends, with a warning in its last week and once it
 * passed (the stores are suspended until the renewal is registered).
 */
function PaidUntil({ paidUntil }: { paidUntil: string }) {
  const days = daysUntil(paidUntil);
  const date = formatDate(paidUntil);
  if (days <= 0) {
    return (
      <p
        role="alert"
        className="w-full rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
      >
        <span className="font-semibold">Tu plan venció el {date}.</span> Tu
        tienda no se ve ni recibe pedidos hasta que registremos tu pago. Hacé la
        transferencia y envianos el comprobante; no se borró nada.
      </p>
    );
  }
  if (days <= 7) {
    return (
      <p
        role="status"
        className="w-full rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
      >
        <span className="font-semibold">
          Tu plan vence el {date} ({days === 1 ? "mañana" : `en ${days} días`}
          ).
        </span>{" "}
        Renovalo con una transferencia y envianos el comprobante para que tu
        tienda siga recibiendo pedidos.
      </p>
    );
  }
  return (
    <p className="w-full text-sm text-muted-foreground">
      Pagado hasta el {date}
    </p>
  );
}

/** The owner's plan: every limit with how much of it the store uses. */
export function StoreUsageView() {
  const [stores, setStores] = useState<StoreRecord[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  useEffect(() => {
    listMyStores()
      .then(setStores)
      .catch(() => setLoadError("No se pudo cargar tu tienda."));
  }, []);
  const store = stores?.[0] ?? null;
  const { usage } = useStoreUsage(store?.id ?? null);

  if (loadError) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {loadError}
      </p>
    );
  }

  if (stores && !store) {
    return (
      <section className="space-y-6">
        <PageHeader tourId="usage" title="Uso del plan" />
        <p className="text-sm text-muted-foreground">
          Creá tu tienda para ver el uso de tu plan.
        </p>
        <Link
          href="/dashboard/store"
          className={cn(buttonVariants(), "rounded-full px-5")}
        >
          Ir a mi tienda
        </Link>
      </section>
    );
  }

  if (!usage) {
    return (
      <section className="space-y-6">
        <PageHeader tourId="usage" title="Uso del plan" />
        <p className="text-sm text-muted-foreground">Cargando…</p>
      </section>
    );
  }

  const { plan, usage: used } = usage;
  const { limits } = plan;

  return (
    <section className="space-y-6">
      <PageHeader
        tourId="usage"
        title="Uso del plan"
        description={`Lo que ${store?.name ?? "tu tienda"} usa de cada límite de tu plan. Al llegar a un límite no se oculta ni se borra nada: solo no podés agregar más.`}
      />

      <div
        className={cn(
          cardBox,
          "flex flex-wrap items-center justify-between gap-3",
        )}
      >
        <div>
          <p className="text-sm text-muted-foreground">Tu plan</p>
          <p className="font-serif text-3xl text-brand-ink">{plan.name}</p>
        </div>
        {usage.price !== null ? (
          <p className="text-right">
            <span className="text-2xl font-medium text-brand-ink">
              {formatMoney(usage.price, plan.currency)}
            </span>
            <span className="text-sm text-muted-foreground"> /mes</span>
            {usage.price < plan.price ? (
              <span className="block text-xs text-muted-foreground">
                Precio normal {formatMoney(plan.price, plan.currency)}/mes
              </span>
            ) : null}
          </p>
        ) : null}
        {usage.paidUntil ? <PaidUntil paidUntil={usage.paidUntil} /> : null}
      </div>

      <div className={card}>
        <h2 className="font-serif text-2xl">Tu tienda</h2>
        <UsageBar
          label="Productos"
          used={used.products}
          limit={limits.maxProducts}
          hint="Cuentan los activos, borradores y archivados; los eliminados no."
        />
        <UsageBar
          label="Espacio de imágenes"
          used={used.storageBytes}
          limit={limits.maxStorageBytes}
          format={formatBytes}
          hint="Las fotos de tus productos, el logo y el banner. Al eliminar un producto o quitarle una foto, ese espacio se libera. Mirá cada una en Imágenes."
        />
        <UsageBar
          label="Importaciones este mes"
          used={used.importsThisMonth}
          limit={limits.maxImportsPerMonth}
          hint="Cada foto o archivo que subís para importar cuenta como una. Se reinician el primer día de cada mes."
        />
      </div>

      <div className={card}>
        <div className="space-y-1">
          <h2 className="font-serif text-2xl">Por producto</h2>
          <p className="text-sm text-muted-foreground">
            Comparado con tu producto que más tiene.
          </p>
        </div>
        <UsageBar
          label="Fotos por producto"
          used={used.mostImagesOnAProduct ?? 0}
          limit={limits.maxImagesPerProduct}
        />
        <UsageBar
          label="Variantes por producto"
          used={used.mostVariantsOnAProduct ?? 0}
          limit={limits.maxVariantsPerProduct}
        />
      </div>

      <div className={card}>
        <h2 className="font-serif text-2xl">Sin límite</h2>
        <ul className="grid gap-2 text-sm text-brand-ink sm:grid-cols-3">
          <li>Pedidos</li>
          <li>Categorías de productos</li>
          <li>Visitas a tu tienda</li>
        </ul>
      </div>
    </section>
  );
}
