"use client";

import type React from "react";
import { useCallback, useEffect, useState } from "react";
import { atLimit, getStoreUsage, type StoreUsage } from "@/lib/plans";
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

/** How much of a limit is used, as a whole percentage (0 to 100). */
function percentOf(used: number, limit: number): number {
  if (limit <= 0) {
    return 100;
  }
  return Math.min(100, Math.round((used / limit) * 100));
}

/**
 * One limit of the plan: what is used of it, a progress bar and its
 * percentage. Amber near the limit, red at it.
 */
export function UsageBar({
  label,
  used,
  limit,
  hint,
  format = (value) => value.toLocaleString("es-NI"),
  className,
}: {
  label: string;
  used: number;
  limit: number | null;
  /** A line under the bar, such as what counts toward the limit. */
  hint?: string;
  format?: (value: number) => string;
  className?: string;
}) {
  const full = atLimit(used, limit);
  const percent = limit === null ? null : percentOf(used, limit);
  return (
    <div className={cn("min-w-0 space-y-2", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-medium text-brand-ink">{label}</span>
        <span
          className={cn(
            "text-sm tabular-nums text-muted-foreground",
            full && "font-medium text-destructive",
          )}
        >
          {limit === null
            ? `${format(used)} · ilimitado`
            : `${format(used)} de ${format(limit)} · ${percent}%`}
        </span>
      </div>
      {limit !== null && percent !== null ? (
        <div
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={`${format(used)} de ${format(limit)}`}
          className="h-2.5 overflow-hidden rounded-full bg-brand-cream"
        >
          <div
            className={cn(
              "h-full rounded-full bg-brand transition-[width]",
              percent >= 90 && "bg-amber-500",
              full && "bg-destructive",
            )}
            style={{ width: `${percent}%` }}
          />
        </div>
      ) : null}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** A white card holding one usage bar, for the top of a page. */
export function UsageBarCard({
  children,
  footer,
}: {
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-2xl border border-brand-line bg-white px-5 py-4">
      {children}
      {footer}
    </section>
  );
}

/** The plan's product limit, for the top of the products page. */
export function ProductsUsageBar({ usage }: { usage: StoreUsage }) {
  const limit = usage.plan.limits.maxProducts;
  return (
    <UsageBarCard
      footer={
        atLimit(usage.usage.products, limit) ? (
          <p className="text-sm text-destructive">
            Llegaste al máximo de productos de tu plan {usage.plan.name}. Tus
            productos siguen visibles; para agregar nuevos, eliminá los que ya
            no vendés.
          </p>
        ) : null
      }
    >
      <UsageBar
        label={`Productos del plan ${usage.plan.name}`}
        used={usage.usage.products}
        limit={limit}
        hint="Cuentan los activos, borradores y archivados; los eliminados no."
      />
    </UsageBarCard>
  );
}

/** The plan's monthly imports, for the top of the import page. */
export function ImportsUsageBar({ usage }: { usage: StoreUsage }) {
  const limit = usage.plan.limits.maxImportsPerMonth;
  return (
    <UsageBarCard
      footer={
        atLimit(usage.usage.importsThisMonth, limit) ? (
          <p className="text-sm text-destructive">
            Ya usaste las importaciones de este mes de tu plan {usage.plan.name}
            . Podés seguir agregando productos a mano, o importar de nuevo el
            próximo mes.
          </p>
        ) : null
      }
    >
      <UsageBar
        label="Importaciones este mes"
        used={usage.usage.importsThisMonth}
        limit={limit}
        hint="Cada foto o archivo que subís cuenta como una importación. Se reinician el primer día de cada mes."
      />
    </UsageBarCard>
  );
}
