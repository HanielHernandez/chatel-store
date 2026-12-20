"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FilterPills } from "@/components/dashboard/filters";
import { PageHeader } from "@/components/dashboard/page-header";
import {
  StoreFilter,
  useStoreOptions,
} from "@/components/dashboard/store-filter";
import { buttonVariants } from "@/components/ui/button";
import { formatMoney } from "@/lib/plans";
import { isAdminRole } from "@/lib/roles";
import { useSessionStore } from "@/lib/session";
import {
  getStoreStats,
  type StatsPeriod,
  type StoreStats,
  type StoreStatsDay,
  statsPeriods,
} from "@/lib/stats";
import { cn } from "@/lib/utils";

const cardBox =
  "rounded-3xl border border-brand-line bg-white px-5 py-5 shadow-[0_10px_30px_rgba(38,58,53,0.06)] sm:px-6";

function number(value: number): string {
  return value.toLocaleString("es-NI");
}

/** "14 dic", for a YYYY-MM-DD day. */
function shortDate(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("es-NI", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

function Tile({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className={cn(cardBox, "space-y-1")}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-3xl font-medium tabular-nums text-brand-ink">
        {value}
      </p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/**
 * One measure per day as thin bars from a shared baseline, with the day's
 * value on hover or focus. Single series, so no legend: the title names it.
 */
function DailyBars({
  title,
  days,
  pick,
  unit,
}: {
  title: string;
  days: StoreStatsDay[];
  pick: (day: StoreStatsDay) => number;
  unit: (value: number) => string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const values = days.map(pick);
  const max = Math.max(...values, 1);
  const total = values.reduce((sum, value) => sum + value, 0);
  const shown = active === null ? null : days[active];
  const first = days[0];
  const last = days.at(-1);

  return (
    <figure className={cn(cardBox, "space-y-3")}>
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="font-medium text-brand-ink">{title}</span>
        <span className="text-sm tabular-nums text-muted-foreground">
          {shown
            ? `${shortDate(shown.date)}: ${unit(pick(shown))}`
            : `Total: ${unit(total)}`}
        </span>
      </figcaption>
      {total === 0 ? (
        <p className="flex h-28 items-center justify-center rounded-xl bg-brand-cream text-sm text-muted-foreground">
          Todavía no hay datos en este período.
        </p>
      ) : (
        <div className="flex h-28 items-end gap-[2px] border-b border-brand-line">
          {days.map((day, index) => {
            const value = values[index] ?? 0;
            return (
              <button
                key={day.date}
                type="button"
                aria-label={`${shortDate(day.date)}: ${unit(value)}`}
                className="group flex h-full min-w-0 flex-1 items-end focus-visible:outline-none"
                onMouseEnter={() => setActive(index)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(index)}
                onBlur={() => setActive(null)}
              >
                <span
                  className={cn(
                    "block w-full rounded-t-[4px] bg-brand transition-opacity",
                    active !== null && active !== index && "opacity-40",
                    "group-focus-visible:ring-2 group-focus-visible:ring-brand-ink",
                  )}
                  style={{
                    height:
                      value > 0 ? `${Math.max((value / max) * 100, 3)}%` : 0,
                  }}
                />
              </button>
            );
          })}
        </div>
      )}
      {first && last ? (
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>{shortDate(first.date)}</span>
          <span>Hoy</span>
        </div>
      ) : null}
    </figure>
  );
}

/** The same numbers as the charts, day by day, newest first. */
function DailyTable({ days }: { days: StoreStatsDay[] }) {
  return (
    <details className={cn(cardBox, "text-sm")}>
      <summary className="cursor-pointer font-medium text-brand-ink">
        Ver día por día
      </summary>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full tabular-nums">
          <thead className="text-left text-muted-foreground">
            <tr>
              <th className="py-1.5 pr-3 font-normal">Día</th>
              <th className="py-1.5 pr-3 text-right font-normal">Visitantes</th>
              <th className="py-1.5 pr-3 text-right font-normal">Tienda</th>
              <th className="py-1.5 pr-3 text-right font-normal">Productos</th>
              <th className="py-1.5 text-right font-normal">Pedidos</th>
            </tr>
          </thead>
          <tbody>
            {[...days].reverse().map((day) => (
              <tr key={day.date} className="border-t border-brand-line">
                <td className="py-1.5 pr-3">{shortDate(day.date)}</td>
                <td className="py-1.5 pr-3 text-right">
                  {number(day.visitors)}
                </td>
                <td className="py-1.5 pr-3 text-right">
                  {number(day.storeViews)}
                </td>
                <td className="py-1.5 pr-3 text-right">
                  {number(day.productViews)}
                </td>
                <td className="py-1.5 text-right">{number(day.orders)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function StatsBody({ stats }: { stats: StoreStats }) {
  const { totals } = stats;
  const views = totals.storeViews + totals.productViews;
  const sales =
    totals.sales.length > 0
      ? totals.sales
          .map((sale) => formatMoney(sale.total, sale.currency))
          .join(" · ")
      : formatMoney(0, "NIO");
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          label="Visitantes"
          value={number(totals.visitors)}
          hint="Personas distintas por día"
        />
        <Tile
          label="Visitas"
          value={number(views)}
          hint={`${number(totals.storeViews)} a la tienda · ${number(totals.productViews)} a productos`}
        />
        <Tile label="Pedidos" value={number(totals.orders)} hint="Recibidos" />
        <Tile
          label="Ventas"
          value={sales}
          hint={`${number(totals.completedOrders)} ${totals.completedOrders === 1 ? "pedido completado" : "pedidos completados"}`}
        />
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <DailyBars
          title="Visitantes por día"
          days={stats.daily}
          pick={(day) => day.visitors}
          unit={(value) =>
            value === 1 ? "1 visitante" : `${number(value)} visitantes`
          }
        />
        <DailyBars
          title="Pedidos por día"
          days={stats.daily}
          pick={(day) => day.orders}
          unit={(value) =>
            value === 1 ? "1 pedido" : `${number(value)} pedidos`
          }
        />
      </div>
      <DailyTable days={stats.daily} />
      <p className="text-xs text-muted-foreground">
        Contamos visitas sin cookies y sin guardar datos de quien entra. No se
        cuentan tus propias visitas ni las de buscadores. Los días van según la
        hora de Nicaragua.
      </p>
    </div>
  );
}

/**
 * Visits and orders of a store over the last 7, 30 or 90 days. An owner
 * sees their store; an admin picks one.
 */
export function StoreStatsView() {
  const user = useSessionStore((state) => state.user);
  const admin = user ? isAdminRole(user.role) : false;
  const { stores, error: storesError } = useStoreOptions(admin);
  const [storeId, setStoreId] = useState<string | null>(null);
  const [days, setDays] = useState<StatsPeriod>(30);
  const [stats, setStats] = useState<StoreStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (stores && !storeId) {
      setStoreId(stores[0]?.id ?? null);
    }
  }, [storeId, stores]);

  useEffect(() => {
    if (!storeId) {
      return;
    }
    let active = true;
    setStats(null);
    setError(null);
    getStoreStats(storeId, days)
      .then((next) => {
        if (active) {
          setStats(next);
        }
      })
      .catch(() => {
        if (active) {
          setError("No se pudieron cargar las estadísticas.");
        }
      });
    return () => {
      active = false;
    };
  }, [days, storeId]);

  const header = (
    <PageHeader
      tourId="stats"
      title="Estadísticas"
      description={
        admin
          ? "Visitas y pedidos de cada tienda."
          : "Cuántas personas ven tu tienda y cuántos pedidos te hacen."
      }
    />
  );

  if (stores && stores.length === 0) {
    return (
      <section className="space-y-6">
        {header}
        <p className="text-sm text-muted-foreground">
          {admin
            ? "Todavía no hay tiendas."
            : "Creá tu tienda para ver sus estadísticas."}
        </p>
        {admin ? null : (
          <Link
            href="/dashboard/store"
            className={cn(buttonVariants(), "rounded-full px-5")}
          >
            Ir a mi tienda
          </Link>
        )}
      </section>
    );
  }

  return (
    <section className="space-y-5">
      {header}
      <div className="flex flex-wrap items-center gap-3">
        {stores && storeId && (admin || stores.length > 1) ? (
          <StoreFilter stores={stores} value={storeId} onChange={setStoreId} />
        ) : null}
        <FilterPills
          label="Período"
          value={String(days)}
          options={statsPeriods.map((period) => ({
            value: String(period),
            label: `${period} días`,
          }))}
          onChange={(value) => setDays(Number(value) as StatsPeriod)}
        />
      </div>
      {storesError || error ? (
        <p role="alert" className="text-sm text-destructive">
          {storesError ?? error}
        </p>
      ) : stats ? (
        <StatsBody stats={stats} />
      ) : (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      )}
    </section>
  );
}
