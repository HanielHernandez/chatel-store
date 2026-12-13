"use client";

import { useCallback, useEffect, useState } from "react";
import {
  atLimit,
  formatBytes,
  formatMoney,
  getStoreUsage,
  type StoreUsage,
} from "@/lib/plans";
import { cn } from "@/lib/utils";

/**
 * A store's plan and usage, or null while loading (or if it failed: limits
 * are still enforced by the API, so the page works without them).
 */
export function useStoreUsage(storeId: string | null) {
  const [usage, setUsage] = useState<StoreUsage | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // reloadKey re-runs this after something changed the usage.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey only re-runs the effect.
  useEffect(() => {
    if (!storeId) {
      setUsage(null);
      return;
    }
    let active = true;
    getStoreUsage(storeId)
      .then((next) => {
        if (active) {
          setUsage(next);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [storeId, reloadKey]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);
  return { usage, reload };
}

/**
 * The most items a list of a product may have: the form's own maximum,
 * lowered by the plan, but never below what the product already has
 * (limits only block adding).
 */
export function listLimit(
  hardMax: number,
  planMax: number | null | undefined,
  existing: number,
): number {
  if (planMax === null || planMax === undefined) {
    return hardMax;
  }
  return Math.min(hardMax, Math.max(planMax, existing));
}

function Meter({
  label,
  used,
  limit,
  format = (value) => value.toLocaleString("es-NI"),
}: {
  label: string;
  used: number;
  limit: number | null;
  format?: (value: number) => string;
}) {
  const full = atLimit(used, limit);
  const ratio = limit ? Math.min(1, used / limit) : 0;
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span
          className={cn(
            "font-medium tabular-nums text-brand-ink",
            full && "text-destructive",
          )}
        >
          {limit === null
            ? `${format(used)} · ilimitado`
            : `${format(used)} de ${format(limit)}`}
        </span>
      </div>
      {limit !== null ? (
        <div
          className="h-1.5 overflow-hidden rounded-full bg-brand-cream"
          aria-hidden="true"
        >
          <div
            className={cn(
              "h-full rounded-full bg-brand",
              ratio >= 0.9 && "bg-amber-500",
              full && "bg-destructive",
            )}
            style={{ width: `${ratio * 100}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}

/** The store's plan and how much of it it uses: products, photos, imports. */
export function PlanUsageCard({ usage }: { usage: StoreUsage }) {
  const { plan } = usage;
  return (
    <section
      aria-label="Uso de tu plan"
      className="space-y-4 rounded-2xl border border-brand-line bg-white px-5 py-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-medium text-brand-ink">Plan {plan.name}</h2>
        {usage.price !== null ? (
          <p className="text-sm text-muted-foreground">
            {formatMoney(usage.price, plan.currency)}/mes
          </p>
        ) : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Meter
          label="Productos"
          used={usage.usage.products}
          limit={plan.limits.maxProducts}
        />
        <Meter
          label="Espacio de fotos"
          used={usage.usage.storageBytes}
          limit={plan.limits.maxStorageBytes}
          format={formatBytes}
        />
        <Meter
          label="Importaciones este mes"
          used={usage.usage.importsThisMonth}
          limit={plan.limits.maxImportsPerMonth}
        />
      </div>
      {atLimit(usage.usage.products, plan.limits.maxProducts) ? (
        <p className="text-sm text-destructive">
          Llegaste al máximo de productos de tu plan. Tus productos siguen
          visibles; para agregar nuevos, eliminá los que ya no vendés.
        </p>
      ) : null}
    </section>
  );
}
