"use client";

import {
  CircleCheck,
  FileSpreadsheet,
  ImageIcon,
  LoaderCircle,
  Play,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { PageHeader } from "@/components/dashboard/page-header";
import { ImportStatusBadge } from "@/components/import-status-badge";
import { useNotificationEvents } from "@/components/notifications";
import { ImportsUsageMeter, useStoreUsage } from "@/components/plan-usage";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { listMyStores, type StoreRecord } from "@/lib/catalog";
import {
  fileKind,
  type ImportJob,
  importErrorMessage,
  isPending,
  listImports,
  maxImportBytes,
  maxImportImageBytes,
  processImport,
  uploadImport,
} from "@/lib/imports";
import { cn } from "@/lib/utils";

const accepted =
  ".xlsx,.xls,.csv,.jpg,.jpeg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif";
const pollMs = 3000;
/** With the live stream open, polling is only a safety net. */
const livePollMs = 20_000;

type PendingUpload = {
  key: string;
  name: string;
  kind: "image" | "sheet";
  /** A local object URL for an image's thumbnail; revoked when replaced. */
  preview: string | null;
  state: "waiting" | "uploading" | "done" | "error";
  jobId?: string;
  error?: string;
};

/** Checks a selection: one spreadsheet, or one or more images. */
function checkSelection(files: File[]): string | null {
  if (files.length === 0) {
    return null;
  }
  const kinds = files.map(fileKind);
  if (kinds.some((kind) => kind === null)) {
    return "Solo podés subir hojas de cálculo (XLSX, XLS o CSV) o imágenes (JPG, PNG, WebP o GIF).";
  }
  const sheets = kinds.filter((kind) => kind === "sheet").length;
  if (sheets > 0 && files.length > 1) {
    return "Subí una hoja de cálculo por vez, sin imágenes junto a ella.";
  }
  for (const file of files) {
    if (file.size <= 0) {
      return `"${file.name}" está vacío.`;
    }
    if (fileKind(file) === "image" && file.size > maxImportImageBytes) {
      return `"${file.name}" pesa más de 7 MB. Subí una versión más liviana.`;
    }
    if (file.size > maxImportBytes) {
      return `"${file.name}" pesa más de 10 MB.`;
    }
  }
  return null;
}

function revokePreviews(items: PendingUpload[]) {
  for (const item of items) {
    if (item.preview) {
      URL.revokeObjectURL(item.preview);
    }
  }
}

const uploadStateLabel: Record<PendingUpload["state"], string> = {
  waiting: "En espera",
  uploading: "Subiendo…",
  done: "Subido",
  error: "Error",
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("es-NI", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

/** The import page: its header, with the monthly imports meter, and the uploader. */
export function ImportUploader({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  const router = useRouter();
  const inputId = useId();
  const [stores, setStores] = useState<StoreRecord[] | null>(null);
  const [storeId, setStoreId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploads, setUploads] = useState<PendingUpload[]>([]);
  const [jobs, setJobs] = useState<ImportJob[] | null>(null);
  const [starting, setStarting] = useState<Set<string>>(new Set());
  const [processError, setProcessError] = useState<string | null>(null);
  // Bumped to restart polling after jobs are sent to process.
  const [pollRound, setPollRound] = useState(0);
  // The current selection's thumbnails, freed on the next one or on leaving.
  const uploadsRef = useRef<PendingUpload[]>([]);
  useEffect(() => () => revokePreviews(uploadsRef.current), []);

  const uploading = uploads.some(
    (upload) => upload.state === "waiting" || upload.state === "uploading",
  );
  const { usage, reload: reloadUsage } = useStoreUsage(storeId);
  const importLimit = usage?.plan.limits.maxImportsPerMonth ?? null;
  const importsLeft =
    usage && importLimit !== null
      ? Math.max(0, importLimit - usage.usage.importsThisMonth)
      : null;
  const importsUsedUp = importsLeft === 0;
  const blocked = uploading || !storeId || importsUsedUp;

  useEffect(() => {
    let active = true;
    listMyStores()
      .then((items) => {
        if (active) {
          setStores(items);
          setStoreId(items[0]?.id ?? null);
        }
      })
      .catch((caught) => {
        if (active) {
          setLoadError(
            importErrorMessage(caught, "No se pudo cargar tu tienda."),
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const refreshJobs = useCallback(async () => {
    try {
      const page = await listImports(10);
      setJobs(page.items);
      return page.items;
    } catch {
      return null;
    }
  }, []);

  // Any import changing status refreshes the list at once.
  const live = useNotificationEvents((notification) => {
    if (notification.importJobId) {
      void refreshJobs();
    }
  });
  const interval = live ? livePollMs : pollMs;

  // Recent imports, polled while any is still being read (every 3 s, or
  // 20 s with live updates). pollRound restarts polling after jobs are
  // sent to process.
  // biome-ignore lint/correctness/useExhaustiveDependencies: pollRound only re-runs the effect.
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function tick() {
      const items = await refreshJobs();
      if (active && items?.some((job) => isPending(job.status))) {
        timer = setTimeout(tick, interval);
      }
    }
    void tick();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [refreshJobs, pollRound, interval]);

  /** Sends uploaded jobs to be read, one request each. */
  async function processJobs(jobIds: string[]) {
    setProcessError(null);
    setStarting((current) => new Set([...current, ...jobIds]));
    const failed: string[] = [];
    for (const jobId of jobIds) {
      try {
        await processImport(jobId);
      } catch (caught) {
        failed.push(
          importErrorMessage(caught, "No se pudo empezar a procesar."),
        );
      }
    }
    setStarting((current) => {
      const next = new Set(current);
      for (const jobId of jobIds) {
        next.delete(jobId);
      }
      return next;
    });
    if (failed.length > 0) {
      setProcessError(failed[0] ?? null);
    }
    setPollRound((round) => round + 1);
    return failed.length === 0;
  }

  const readyJobs = (jobs ?? []).filter((job) => job.status === "uploaded");
  const uploadedNow = uploads.filter(
    (item): item is PendingUpload & { jobId: string } =>
      item.state === "done" &&
      item.jobId !== undefined &&
      readyJobs.some((job) => job.id === item.jobId),
  );

  const processingNow = uploadedNow.some((item) => starting.has(item.jobId));

  /**
   * Processes the files just uploaded. A single file then opens its import
   * page so the seller can follow it; several stay listed here.
   */
  async function processUploaded() {
    const jobIds = uploadedNow.map((item) => item.jobId);
    const ok = await processJobs(jobIds);
    const only = jobIds[0];
    if (ok && jobIds.length === 1 && only) {
      router.push(`/dashboard/products/import/${only}`);
    }
  }

  async function upload(files: File[]) {
    if (!storeId || uploading) {
      return;
    }
    const problem =
      importsLeft !== null && files.length > importsLeft
        ? `Te ${importsLeft === 1 ? "queda 1 importación" : `quedan ${importsLeft} importaciones`} este mes en tu plan${usage ? ` ${usage.plan.name}` : ""}: elegí ${importsLeft === 1 ? "un archivo" : `hasta ${importsLeft} archivos`}. Cada foto o archivo cuenta como una importación.`
        : checkSelection(files);
    setError(problem);
    if (problem || files.length === 0) {
      return;
    }

    const queue: PendingUpload[] = files.map((file, index) => {
      const kind = fileKind(file) ?? "sheet";
      return {
        key: `${Date.now()}-${index}`,
        name: file.name,
        kind,
        preview: kind === "image" ? URL.createObjectURL(file) : null,
        state: "waiting",
      };
    });
    revokePreviews(uploadsRef.current);
    uploadsRef.current = queue;
    setUploads(queue);

    // One job per file, one upload at a time.
    for (const [index, file] of files.entries()) {
      const entry = queue[index] as PendingUpload;
      setUploads((current) =>
        current.map((item) =>
          item.key === entry.key ? { ...item, state: "uploading" } : item,
        ),
      );
      try {
        const { jobId } = await uploadImport(storeId, file);
        setUploads((current) =>
          current.map((item) =>
            item.key === entry.key ? { ...item, state: "done", jobId } : item,
          ),
        );
      } catch (caught) {
        const message = importErrorMessage(
          caught,
          "No se pudo subir el archivo.",
        );
        setUploads((current) =>
          current.map((item) =>
            item.key === entry.key
              ? { ...item, state: "error", error: message }
              : item,
          ),
        );
      }
    }

    void refreshJobs();
    reloadUsage();
  }

  const header = (
    <PageHeader
      title={title}
      description={description}
      meter={usage ? <ImportsUsageMeter usage={usage} /> : null}
    />
  );

  if (loadError) {
    return (
      <section className="space-y-6">
        {header}
        <p role="alert" className="text-sm text-destructive">
          {loadError}
        </p>
      </section>
    );
  }

  if (stores && stores.length === 0) {
    return (
      <section className="space-y-6">
        {header}
        <Card className="max-w-xl border-brand-line">
          <CardHeader>
            <CardTitle>Primero necesitás una tienda</CardTitle>
            <CardDescription>
              Los productos que importes se guardan en tu tienda.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link
              href="/dashboard/store"
              className={cn(buttonVariants(), "rounded-full px-5")}
            >
              Ir a mi tienda
            </Link>
          </CardContent>
        </Card>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      {header}
      <div className="space-y-8">
        <div className="space-y-4 rounded-3xl border border-brand-line bg-white px-5 py-6 shadow-[0_10px_30px_rgba(38,58,53,0.06)] sm:px-7">
          {stores && stores.length > 1 ? (
            <div className="max-w-sm space-y-1.5">
              <Label htmlFor={`${inputId}-store`}>Tienda</Label>
              <Select
                value={storeId}
                onValueChange={(value) => setStoreId(value)}
              >
                <SelectTrigger
                  id={`${inputId}-store`}
                  className="h-12 w-full rounded-xl bg-brand-cream"
                >
                  <SelectValue placeholder="Elegí una tienda">
                    {(value: string | null) =>
                      stores.find((store) => store.id === value)?.name ??
                      "Elegí una tienda"
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {stores.map((store) => (
                    <SelectItem key={store.id} value={store.id}>
                      {store.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <label
            htmlFor={inputId}
            onDragOver={(event) => {
              event.preventDefault();
              if (!blocked) {
                setDragging(true);
              }
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              void upload([...event.dataTransfer.files]);
            }}
            className={cn(
              "flex min-h-52 cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-brand-line bg-brand-cream px-6 py-8 text-center text-brand-ink transition-colors",
              dragging && "border-brand bg-white",
              blocked && "pointer-events-none opacity-60",
            )}
          >
            <input
              id={inputId}
              type="file"
              multiple
              accept={accepted}
              className="sr-only"
              disabled={blocked}
              onChange={(event) => {
                void upload([...(event.target.files ?? [])]);
                event.target.value = "";
              }}
            />
            <span className="flex size-12 items-center justify-center rounded-full bg-white text-brand shadow-sm">
              <Upload aria-hidden="true" className="size-5" />
            </span>
            <span className="text-base font-medium">
              {uploading
                ? "Subiendo…"
                : "Arrastrá tu catálogo acá o hacé clic para elegirlo"}
            </span>
            <span className="text-sm text-muted-foreground">
              Una hoja de cálculo, o una o varias fotos de tu catálogo.
            </span>
          </label>

          {importsUsedUp && usage ? (
            <p className="text-sm text-destructive">
              Ya usaste las importaciones de este mes de tu plan{" "}
              {usage.plan.name}. Podés seguir agregando productos a mano, o
              importar de nuevo el próximo mes.
            </p>
          ) : null}

          <div className="grid gap-3 text-sm sm:grid-cols-2">
            <div className="flex gap-3 rounded-2xl border border-brand-line p-4">
              <FileSpreadsheet
                aria-hidden="true"
                className="mt-0.5 size-5 shrink-0 text-brand"
              />
              <div className="space-y-1">
                <p className="font-medium text-brand-ink">Hoja de cálculo</p>
                <p className="text-muted-foreground">
                  XLSX, XLS o CSV, de una en una y hasta 10 MB. Usamos la
                  primera hoja: la primera fila con los títulos de las columnas
                  (por ejemplo Producto, Precio, Moneda) y hasta 5.000
                  productos.
                </p>
              </div>
            </div>
            <div className="flex gap-3 rounded-2xl border border-brand-line p-4">
              <ImageIcon
                aria-hidden="true"
                className="mt-0.5 size-5 shrink-0 text-brand"
              />
              <div className="space-y-1">
                <p className="font-medium text-brand-ink">Fotos del catálogo</p>
                <p className="text-muted-foreground">
                  JPG, PNG, WebP o GIF, hasta 7 MB cada una. Podés subir varias
                  a la vez: cada foto se lee y se revisa por separado.
                </p>
              </div>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Primero subís el archivo y después tocás <strong>Procesar</strong>{" "}
            para que lo leamos. Podés hacer hasta 20 importaciones por día. Nada
            se publica hasta que revises y confirmes los productos.
          </p>

          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}

          {uploads.length > 0 ? (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {uploads.map((item) => (
                <li
                  key={item.key}
                  className={cn(
                    "flex items-center gap-3 rounded-2xl border border-brand-line bg-white p-3 text-sm",
                    item.state === "error" && "border-destructive/50",
                  )}
                >
                  <span className="relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-brand-cream text-brand">
                    {item.preview ? (
                      // A local blob URL: next/image cannot optimize it.
                      // biome-ignore lint/performance/noImgElement: blob preview
                      <img
                        src={item.preview}
                        alt=""
                        className="size-full object-cover"
                      />
                    ) : item.kind === "sheet" ? (
                      <FileSpreadsheet aria-hidden="true" className="size-6" />
                    ) : (
                      <ImageIcon aria-hidden="true" className="size-6" />
                    )}
                    {item.state === "uploading" ? (
                      <span className="absolute inset-0 flex items-center justify-center bg-white/70">
                        <LoaderCircle
                          aria-hidden="true"
                          className="size-5 animate-spin"
                        />
                      </span>
                    ) : null}
                  </span>
                  <span className="min-w-0 flex-1 space-y-0.5">
                    <span className="block truncate font-medium text-brand-ink">
                      {item.name}
                    </span>
                    {item.state === "error" ? (
                      <span className="block text-destructive">
                        {item.error}
                      </span>
                    ) : (
                      <span
                        className={cn(
                          "flex items-center gap-1",
                          item.state === "done"
                            ? "text-brand"
                            : "text-muted-foreground",
                        )}
                      >
                        {item.state === "done" ? (
                          <CircleCheck aria-hidden="true" className="size-4" />
                        ) : null}
                        {uploadStateLabel[item.state]}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}

          <Button
            type="button"
            className="h-11 rounded-full px-6"
            disabled={uploading || uploadedNow.length === 0 || processingNow}
            onClick={() => void processUploaded()}
          >
            {processingNow ? (
              <LoaderCircle aria-hidden="true" className="animate-spin" />
            ) : (
              <Play aria-hidden="true" />
            )}
            {uploadedNow.length > 1
              ? `Procesar ${uploadedNow.length} archivos`
              : "Procesar"}
          </Button>
        </div>

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-serif text-2xl">Importaciones recientes</h2>
            {readyJobs.length > 1 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full"
                disabled={readyJobs.some((job) => starting.has(job.id))}
                onClick={() => processJobs(readyJobs.map((job) => job.id))}
              >
                <Play aria-hidden="true" />
                Procesar las {readyJobs.length} listas
              </Button>
            ) : null}
          </div>
          {processError ? (
            <p role="alert" className="text-sm text-destructive">
              {processError}
            </p>
          ) : null}
          {jobs === null ? (
            <p className="text-sm text-muted-foreground">Cargando…</p>
          ) : jobs.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Todavía no importaste ningún archivo.
            </p>
          ) : (
            <ul className="divide-y divide-brand-line rounded-2xl border border-brand-line bg-white">
              {jobs.map((job) => (
                <li
                  key={job.id}
                  className="flex items-center gap-2 pr-3 hover:bg-brand-cream"
                >
                  <Link
                    href={`/dashboard/products/import/${job.id}`}
                    className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {job.kind === "sheet" ? (
                        <FileSpreadsheet
                          aria-hidden="true"
                          className="size-4 shrink-0 text-brand"
                        />
                      ) : (
                        <ImageIcon
                          aria-hidden="true"
                          className="size-4 shrink-0 text-brand"
                        />
                      )}
                      <span className="truncate font-medium">
                        {job.originalFilename}
                      </span>
                    </span>
                    <span className="flex items-center gap-3 text-sm text-muted-foreground">
                      {formatDate(job.createdAt)}
                      <ImportStatusBadge status={job.status} />
                    </span>
                  </Link>
                  {job.status === "uploaded" ? (
                    <Button
                      type="button"
                      size="sm"
                      className="shrink-0 rounded-full"
                      disabled={starting.has(job.id)}
                      onClick={() => processJobs([job.id])}
                    >
                      {starting.has(job.id) ? (
                        <LoaderCircle
                          aria-hidden="true"
                          className="animate-spin"
                        />
                      ) : (
                        <Play aria-hidden="true" />
                      )}
                      Procesar
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </section>
  );
}
