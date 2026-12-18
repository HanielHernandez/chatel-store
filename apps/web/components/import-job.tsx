"use client";

import {
  ArrowLeft,
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  Play,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ImportReview } from "@/components/import-review";
import { ImportStatusBadge } from "@/components/import-status-badge";
import { useNotificationEvents } from "@/components/notifications";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  getImport,
  type ImportConfirmResult,
  type ImportJobDetail,
  importErrorMessage,
  isPending,
  processImport,
} from "@/lib/imports";
import { cn } from "@/lib/utils";

const pollMs = 3000;
/** With the live stream open, polling is only a safety net. */
const livePollMs = 20_000;

function plural(count: number, one: string, many: string) {
  return `${count.toLocaleString("es-NI")} ${count === 1 ? one : many}`;
}

function ImportSummary({ result }: { result: ImportConfirmResult }) {
  const rows = [
    { label: "Creados", value: result.created, hint: "ya activos" },
    {
      label: "Actualizados",
      value: result.updated,
      hint: "productos existentes",
    },
    { label: "Omitidos", value: result.skipped, hint: "por vos" },
    { label: "Con errores", value: result.invalid, hint: "no se guardaron" },
  ];
  return (
    <div className="space-y-6 rounded-3xl border border-brand-line bg-white px-5 py-8 text-center shadow-[0_10px_30px_rgba(38,58,53,0.06)] sm:px-8">
      <CircleCheck
        aria-hidden="true"
        className="mx-auto size-10 text-emerald-600"
      />
      <div className="space-y-2">
        <h2 className="font-serif text-3xl">Importación confirmada</h2>
        <p className="text-muted-foreground">
          {result.created + result.updated > 0
            ? `Guardamos ${plural(result.created + result.updated, "producto", "productos")} en tu catálogo como activos.`
            : "No se guardó ningún producto."}
          {result.variants
            ? ` Incluyen ${plural(result.variants, "variante", "variantes")}.`
            : ""}
          {result.categoriesCreated
            ? ` Creamos ${plural(result.categoriesCreated, "categoría nueva", "categorías nuevas")}.`
            : ""}
        </p>
      </div>
      <dl className="mx-auto grid max-w-2xl grid-cols-2 gap-3 sm:grid-cols-4">
        {rows.map((row) => (
          <div
            key={row.label}
            className="rounded-2xl border border-brand-line bg-brand-cream px-3 py-4"
          >
            <dt className="text-sm text-muted-foreground">{row.label}</dt>
            <dd className="font-serif text-3xl text-brand-ink">
              {row.value.toLocaleString("es-NI")}
            </dd>
            <dd className="text-xs text-muted-foreground">{row.hint}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap justify-center gap-2">
        <Link
          href="/dashboard/products"
          className={cn(buttonVariants(), "h-11 rounded-full px-6")}
        >
          Ver productos
        </Link>
        <Link
          href="/dashboard/products/import"
          className={cn(
            buttonVariants({ variant: "outline" }),
            "h-11 rounded-full px-6",
          )}
        >
          Importar otro archivo
        </Link>
      </div>
    </div>
  );
}

export function ImportJobView({ jobId }: { jobId: string }) {
  const [job, setJob] = useState<ImportJobDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const next = await getImport(jobId);
    setJob(next);
    setError(null);
    return next;
  }, [jobId]);

  const pending = job ? isPending(job.status) : true;
  const statusRef = useRef(job?.status);
  statusRef.current = job?.status;

  // A status change of this job arrives live: load it right away.
  const live = useNotificationEvents((notification) => {
    if (
      notification.importJobId === jobId &&
      notification.data.status !== statusRef.current
    ) {
      reload().catch(() => {});
    }
  });
  const interval = live ? livePollMs : pollMs;

  // Load the job, then poll while it is queued or being read: every 3 s,
  // or every 20 s when live updates are on.
  useEffect(() => {
    if (!pending) {
      return;
    }
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function tick() {
      try {
        const next = await reload();
        if (active && isPending(next.status)) {
          timer = setTimeout(tick, interval);
        }
      } catch (caught) {
        if (active) {
          setError(
            importErrorMessage(caught, "No se pudo cargar la importación."),
          );
          // Keep trying through a dropped connection.
          timer = setTimeout(tick, interval);
        }
      }
    }
    void tick();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [reload, pending, interval]);

  async function start() {
    setStarting(true);
    setStartError(null);
    try {
      const queued = await processImport(jobId);
      // Polling resumes because the status is now pending.
      setJob((current) =>
        current ? { ...current, status: queued.status, error: null } : current,
      );
    } catch (caught) {
      setStartError(
        importErrorMessage(caught, "No se pudo empezar a procesar."),
      );
    } finally {
      setStarting(false);
    }
  }

  const processButton = (label: string) => (
    <div className="space-y-2">
      <Button
        type="button"
        onClick={start}
        disabled={starting}
        className="h-11 rounded-full px-6"
      >
        {starting ? (
          <LoaderCircle aria-hidden="true" className="animate-spin" />
        ) : (
          <Play aria-hidden="true" />
        )}
        {starting ? "Enviando…" : label}
      </Button>
      {startError ? (
        <p role="alert" className="text-sm text-destructive">
          {startError}
        </p>
      ) : null}
    </div>
  );

  return (
    <section className="space-y-6">
      <div className="space-y-3">
        <Link
          href="/dashboard/products/import"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-brand-ink"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Importaciones
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 truncate font-serif text-4xl">
            {job?.originalFilename ?? "Importación"}
          </h1>
          {job ? <ImportStatusBadge status={job.status} /> : null}
        </div>
      </div>

      {error && !job ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {!job ? (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      ) : job.status === "uploaded" ? (
        <div className="flex flex-col items-center gap-4 rounded-3xl border border-brand-line bg-white px-6 py-12 text-center shadow-[0_10px_30px_rgba(38,58,53,0.06)]">
          <CircleCheck aria-hidden="true" className="size-8 text-emerald-600" />
          <div className="space-y-1">
            <p className="text-lg font-medium">Archivo subido</p>
            <p className="max-w-md text-sm text-muted-foreground">
              {job.kind === "sheet"
                ? "Cuando quieras, procesalo: leemos las columnas y te mostramos los productos para revisar."
                : "Cuando quieras, procesalo: leemos los productos de la imagen y te los mostramos para revisar."}{" "}
              Nada se guarda en tu tienda hasta que confirmes.
            </p>
          </div>
          {processButton("Procesar archivo")}
        </div>
      ) : job.status === "uploading" ? (
        <div
          role="alert"
          className="space-y-4 rounded-3xl border border-brand-line bg-white px-6 py-8"
        >
          <p className="font-medium">La subida no terminó</p>
          <p className="text-sm text-muted-foreground">
            No recibimos la imagen completa. Subila de nuevo.
          </p>
          <Link
            href="/dashboard/products/import"
            className={cn(buttonVariants(), "h-11 rounded-full px-6")}
          >
            Subir de nuevo
          </Link>
        </div>
      ) : isPending(job.status) ? (
        <div
          aria-live="polite"
          className="flex flex-col items-center gap-3 rounded-3xl border border-brand-line bg-white px-6 py-12 text-center"
        >
          <LoaderCircle
            aria-hidden="true"
            className="size-8 animate-spin text-brand"
          />
          <p className="text-lg font-medium">
            {job.status === "queued"
              ? "Tu archivo está en la fila…"
              : job.kind === "sheet"
                ? "Estamos leyendo tu hoja de cálculo…"
                : "Estamos leyendo los productos de tu imagen…"}
          </p>
          <p className="max-w-md text-sm text-muted-foreground">
            Puede tardar un minuto. Podés salir de esta página: la importación
            sigue y la encontrás en Importaciones recientes.
          </p>
        </div>
      ) : job.status === "failed" ? (
        <div
          role="alert"
          className="space-y-4 rounded-3xl border border-destructive/30 bg-destructive/5 px-6 py-8"
        >
          <div className="flex gap-3">
            <CircleAlert
              aria-hidden="true"
              className="size-5 shrink-0 text-destructive"
            />
            <div className="space-y-1">
              <p className="font-medium text-destructive">
                No pudimos leer este archivo
              </p>
              <p className="text-sm text-brand-ink">
                {job.error ?? "Probá subirlo de nuevo."}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-start gap-2">
            {processButton("Procesar de nuevo")}
            <Link
              href="/dashboard/products/import"
              className={cn(
                buttonVariants({ variant: "outline" }),
                "h-11 rounded-full px-6",
              )}
            >
              Subir otro archivo
            </Link>
          </div>
        </div>
      ) : job.status === "completed" && job.confirmResult ? (
        <ImportSummary result={job.confirmResult} />
      ) : (
        <ImportReview
          job={job}
          onChange={setJob}
          onReload={reload}
          onConfirmed={(result) =>
            setJob((current) =>
              current
                ? { ...current, status: "completed", confirmResult: result }
                : current,
            )
          }
        />
      )}
    </section>
  );
}
