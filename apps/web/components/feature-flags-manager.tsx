"use client";

import { Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { FilterSelect } from "@/components/dashboard/filters";
import { PageHeader } from "@/components/dashboard/page-header";
import { useStoreOptions } from "@/components/dashboard/store-filter";
import { Switch } from "@/components/site-content-manager";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  type FeatureFlag,
  type FeatureFlagDetail,
  getFeatureFlag,
  listFeatureFlags,
  setFeatureFlagForAll,
  setFeatureFlagForStore,
} from "@/lib/feature-flags";
import { cn } from "@/lib/utils";

const cardBox =
  "rounded-3xl border border-brand-line bg-white shadow-[0_10px_30px_rgba(38,58,53,0.06)]";

const noStore = "";

function errorText(caught: unknown): string {
  return caught instanceof Error && caught.message
    ? caught.message
    : "No se pudo guardar el cambio.";
}

function FlagCard({ flag }: { flag: FeatureFlag }) {
  const [detail, setDetail] = useState<FeatureFlagDetail | null>(null);
  const [pick, setPick] = useState(noStore);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { stores } = useStoreOptions(true);

  useEffect(() => {
    let active = true;
    getFeatureFlag(flag.key)
      .then((next) => {
        if (active) setDetail(next);
      })
      .catch(() => {
        if (active) setError("No se pudo cargar la lista de tiendas.");
      });
    return () => {
      active = false;
    };
  }, [flag.key]);

  async function run(change: () => Promise<FeatureFlagDetail>) {
    setBusy(true);
    setError(null);
    try {
      setDetail(await change());
      return true;
    } catch (caught) {
      setError(errorText(caught));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const current = detail ?? { ...flag, stores: [] };
  const enabledIds = new Set(current.stores.map((store) => store.id));
  const available = (stores ?? []).filter((store) => !enabledIds.has(store.id));

  return (
    <article className={cn(cardBox, "space-y-5 px-5 py-5")}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold">{current.name}</h2>
            <Badge variant={current.enabledForAll ? "default" : "secondary"}>
              {current.enabledForAll
                ? "Todas las tiendas"
                : `${current.stores.length} ${current.stores.length === 1 ? "tienda" : "tiendas"}`}
            </Badge>
          </div>
          {current.description ? (
            <p className="max-w-xl text-sm text-muted-foreground">
              {current.description}
            </p>
          ) : null}
        </div>
        <Switch
          checked={current.enabledForAll}
          disabled={busy || !detail}
          label="Activar para todas las tiendas"
          onChange={(next) =>
            void run(() => setFeatureFlagForAll(flag.key, next))
          }
        />
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-medium">Tiendas con la función activa</h3>
        {current.enabledForAll ? (
          <p className="text-sm text-muted-foreground">
            Está activa para todas. Si la apagás para todas, esta lista sigue
            teniéndola.
          </p>
        ) : null}
        {detail && current.stores.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Ninguna tienda la tiene todavía.
          </p>
        ) : null}
        {current.stores.length > 0 ? (
          <ul className="divide-y divide-brand-line rounded-2xl border border-brand-line">
            {current.stores.map((store) => (
              <li
                key={store.id}
                className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
              >
                <span className="min-w-0 truncate">
                  {store.name}
                  {store.status !== "ACTIVE" ? (
                    <span className="ml-2 text-xs text-muted-foreground">
                      ({store.status === "DRAFT" ? "borrador" : "no pública"})
                    </span>
                  ) : null}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    void run(() =>
                      setFeatureFlagForStore(flag.key, store.id, false),
                    )
                  }
                >
                  <X aria-hidden="true" />
                  Quitar
                </Button>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <FilterSelect
            label="Elegí una tienda"
            value={pick}
            onChange={setPick}
            className="sm:w-72"
            options={available.map((store) => ({
              value: store.id,
              label: store.name,
            }))}
          />
          <Button
            className="rounded-full"
            disabled={busy || !pick || !detail}
            onClick={async () => {
              const storeId = pick;
              if (
                await run(() => setFeatureFlagForStore(flag.key, storeId, true))
              ) {
                setPick(noStore);
              }
            }}
          >
            <Plus aria-hidden="true" />
            Activar para esta tienda
          </Button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </article>
  );
}

/** `/dashboard/features`: admins turn modules on for every store or some. */
export function FeatureFlagsManager() {
  const [flags, setFlags] = useState<FeatureFlag[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    listFeatureFlags()
      .then((next) => {
        if (active) setFlags(next);
      })
      .catch(() => {
        if (active) setError("No se pudieron cargar las funciones.");
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="space-y-5">
      <PageHeader
        title="Funciones"
        description="Activá módulos para todas las tiendas o solo para algunas. Las tiendas sin la función no la ven en su panel."
      />
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {flags === null && !error ? (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      ) : null}
      {flags?.map((flag) => (
        <FlagCard key={flag.key} flag={flag} />
      ))}
    </section>
  );
}
