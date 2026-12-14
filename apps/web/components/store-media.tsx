"use client";

import { ExternalLink, ImageIcon, ImagePlus } from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { Pagination } from "@/components/dashboard/data-table";
import {
  allValue,
  FilterPills,
  FilterSelect,
  Toolbar,
} from "@/components/dashboard/filters";
import { PageHeader } from "@/components/dashboard/page-header";
import {
  StoreFilter,
  useStoreOptions,
} from "@/components/dashboard/store-filter";
import { usePagedList } from "@/components/dashboard/use-paged-list";
import { ImageDropzone } from "@/components/image-dropzone";
import { StorageUsageMeter, useStoreUsage } from "@/components/plan-usage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  type FileUse,
  listStoreFiles,
  type StoreFileKind,
  type StoreFileRecord,
  type StoreFilesPage,
} from "@/lib/files";
import { atLimit, formatBytes } from "@/lib/plans";
import { isAdminRole } from "@/lib/roles";
import { useSessionStore } from "@/lib/session";

const pageSize = 24;

const kindLabels: Record<StoreFileKind, string> = {
  product: "Producto",
  logo: "Logo",
  cover: "Banner",
};

type KindFilter = StoreFileKind | typeof allValue;
type UseFilter = "used" | "unused" | typeof allValue;

const kindOptions: { value: KindFilter; label: string }[] = [
  { value: allValue, label: "Todos los tipos" },
  { value: "product", label: "Productos" },
  { value: "logo", label: "Logo" },
  { value: "cover", label: "Banner" },
];

const useOptions: { value: UseFilter; label: string }[] = [
  { value: allValue, label: "Todas" },
  { value: "used", label: "En uso" },
  { value: "unused", label: "Sin usar" },
];

/** A size in KB under a megabyte, else in MB. */
function formatSize(bytes: number | null): string {
  if (bytes === null) {
    return "—";
  }
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString("es-NI")} KB`;
  }
  return formatBytes(bytes);
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString("es-NI", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function UsedBy({ uses }: { uses: FileUse[] }) {
  if (uses.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No se muestra en ningún lado. Después de un día deja de contar en tu
        espacio.
      </p>
    );
  }
  return (
    <ul className="space-y-1.5 text-sm">
      {uses.map((use) =>
        use.type === "product" ? (
          <li key={use.id}>
            <Link
              href={`/dashboard/products/${use.id}/edit`}
              className="font-medium text-brand-ink underline underline-offset-4 hover:text-brand"
            >
              {use.name}
            </Link>
          </li>
        ) : (
          <li key={use.type} className="text-brand-ink">
            {use.type === "logo" ? "Logo de la tienda" : "Banner de la tienda"}
          </li>
        ),
      )}
    </ul>
  );
}

/** One image of the grid: its thumbnail and name. Opens the preview. */
function ImageTile({
  file,
  onOpen,
}: {
  file: StoreFileRecord;
  onOpen: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="group block w-full overflow-hidden rounded-2xl border border-brand-line bg-white text-left transition-shadow hover:shadow-[0_10px_30px_rgba(38,58,53,0.10)] focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <span className="relative block aspect-square bg-brand-cream">
          {/* biome-ignore lint/performance/noImgElement: images come from the storage host */}
          <img
            src={file.url}
            alt=""
            loading="lazy"
            className="size-full object-cover transition-transform group-hover:scale-[1.02]"
          />
          {file.usedBy.length === 0 ? (
            <Badge
              variant="secondary"
              className="absolute top-2 left-2 bg-white/90 text-brand-ink"
            >
              Sin usar
            </Badge>
          ) : null}
        </span>
        <span className="block space-y-0.5 px-3 py-2.5">
          <span
            className="block truncate text-sm font-medium text-brand-ink"
            title={file.name}
          >
            {file.name}
          </span>
          <span className="block text-xs text-muted-foreground">
            {kindLabels[file.kind]} · {formatSize(file.bytes)}
          </span>
        </span>
      </button>
    </li>
  );
}

/** The image large, with its details and where it is shown on the right. */
function PreviewDialog({
  file,
  onOpenChange,
}: {
  file: StoreFileRecord | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={file !== null} onOpenChange={onOpenChange}>
      <DialogContent className="w-[min(100%-2rem,64rem)] overflow-hidden p-0">
        {file ? (
          <div className="grid max-h-[85vh] md:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="flex min-h-64 items-center justify-center bg-brand-ink/95 p-4">
              {/* biome-ignore lint/performance/noImgElement: images come from the storage host */}
              <img
                src={file.url}
                alt={file.name}
                className="max-h-[40vh] max-w-full rounded-lg object-contain md:max-h-[80vh]"
              />
            </div>
            <div className="space-y-6 overflow-y-auto p-6">
              <DialogHeader>
                <DialogTitle className="text-xl break-all">
                  {file.name}
                </DialogTitle>
                <DialogDescription>{kindLabels[file.kind]}</DialogDescription>
              </DialogHeader>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted-foreground">Peso</dt>
                <dd className="text-right tabular-nums text-brand-ink">
                  {formatSize(file.bytes)}
                </dd>
                <dt className="text-muted-foreground">Formato</dt>
                <dd className="text-right text-brand-ink">
                  {file.contentType.replace("image/", "").toUpperCase()}
                </dd>
                <dt className="text-muted-foreground">Subida</dt>
                <dd className="text-right text-brand-ink">
                  {formatDate(file.createdAt)}
                </dd>
              </dl>
              <section className="space-y-2">
                <h3 className="text-sm font-semibold text-brand-ink">
                  Dónde se usa
                </h3>
                <UsedBy uses={file.usedBy} />
              </section>
              <a
                href={file.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-brand underline-offset-4 hover:underline"
              >
                <ExternalLink aria-hidden="true" className="size-4" />
                Abrir original
              </a>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** A dropzone that uploads images to the store's library. */
function AddImagesDialog({
  open,
  storeId,
  full,
  onOpenChange,
  onUploaded,
}: {
  open: boolean;
  storeId: string;
  /** The store reached its plan storage. */
  full: boolean;
  onOpenChange: (open: boolean) => void;
  onUploaded: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [added, setAdded] = useState(0);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) {
          onOpenChange(next);
          if (!next) {
            setAdded(0);
          }
        }
      }}
    >
      <DialogContent className="w-[min(100%-2rem,32rem)]">
        <DialogHeader>
          <DialogTitle>Agregar imágenes</DialogTitle>
          <DialogDescription>
            Se guardan como fotos de productos. Las que no pongas en un producto
            dejan de contar en tu espacio después de un día.
          </DialogDescription>
        </DialogHeader>
        <ImageDropzone
          label=""
          kind="product"
          storeId={storeId}
          value={null}
          multiple
          disabled={full}
          className="mt-4"
          onPendingChange={setPending}
          onChange={(url) => {
            if (url) {
              setAdded((count) => count + 1);
              onUploaded();
            }
          }}
        />
        {full ? (
          <p className="mt-3 text-sm text-destructive">
            Llegaste al espacio de imágenes de tu plan.
          </p>
        ) : null}
        {added > 0 ? (
          <p role="status" className="mt-3 text-sm text-brand-ink">
            {added === 1
              ? "Se agregó 1 imagen."
              : `Se agregaron ${added} imágenes.`}
          </p>
        ) : null}
        <div className="mt-5 flex justify-end">
          <Button
            type="button"
            variant="outline"
            className="rounded-full px-5"
            disabled={pending}
            onClick={() => {
              onOpenChange(false);
              setAdded(0);
            }}
          >
            Listo
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A store's images as thumbnails: each one opens a preview with its size and
 * where it is shown. An owner sees their store; an admin picks one.
 */
export function StoreMedia() {
  const user = useSessionStore((state) => state.user);
  const admin = user ? isAdminRole(user.role) : false;
  const { stores, error: storesError } = useStoreOptions(admin);
  const [chosenStore, setChosenStore] = useState<string | null>(null);
  const storeId = chosenStore ?? stores?.[0]?.id ?? null;
  const { usage, reload: reloadUsage } = useStoreUsage(storeId);
  const [kind, setKind] = useState<KindFilter>(allValue);
  const [use, setUse] = useState<UseFilter>(allValue);
  const [page, setPage] = useState(1);
  const [previewing, setPreviewing] = useState<StoreFileRecord | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(
    (nextPage: number) =>
      listStoreFiles(storeId ?? "", {
        page: nextPage,
        pageSize,
        kind: kind === allValue ? undefined : kind,
        used: use === allValue ? undefined : use === "used",
      }),
    [storeId, kind, use],
  );
  const { result, loading, error, reload } = usePagedList<StoreFileRecord>(
    storeId ? load : null,
    page,
    "No se pudieron cargar las imágenes.",
  );
  const files = result as StoreFilesPage | null;
  const storageFull = usage
    ? atLimit(usage.usage.storageBytes, usage.plan.limits.maxStorageBytes)
    : false;

  const storeName =
    stores?.find((store) => store.id === storeId)?.name ?? "tu tienda";
  const message = storesError ?? error;

  return (
    <section className="space-y-6">
      <PageHeader
        title="Imágenes"
        description={`Las imágenes de ${storeName}. Tocá una para verla con su peso y dónde se muestra.`}
        meter={usage ? <StorageUsageMeter usage={usage} /> : null}
        actions={
          storeId ? (
            <Button
              type="button"
              className="h-11 rounded-full px-5"
              disabled={storageFull}
              title={
                storageFull
                  ? "Llegaste al espacio de imágenes de tu plan."
                  : undefined
              }
              onClick={() => setAdding(true)}
            >
              <ImagePlus aria-hidden="true" />
              Agregar imágenes
            </Button>
          ) : null
        }
      />

      {stores && stores.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {admin
            ? "Todavía no hay tiendas."
            : "Creá tu tienda para ver sus imágenes."}
        </p>
      ) : null}

      <Toolbar>
        {admin && stores && storeId ? (
          <StoreFilter
            stores={stores}
            value={storeId}
            onChange={(value) => {
              setChosenStore(value);
              setPage(1);
            }}
          />
        ) : null}
        <FilterPills
          label="Uso"
          value={use}
          options={useOptions}
          onChange={(value) => {
            setUse(value);
            setPage(1);
          }}
        />
        <FilterSelect
          label="Tipo"
          value={kind}
          options={kindOptions}
          onChange={(value) => {
            setKind(value as KindFilter);
            setPage(1);
          }}
        />
      </Toolbar>

      {message ? (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      ) : null}

      {files === null && storeId ? (
        <ul
          aria-busy="true"
          aria-label="Cargando imágenes"
          className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6"
        >
          {Array.from({ length: 6 }, (_, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity.
            <li key={index} className="space-y-2">
              <Skeleton className="aspect-square w-full rounded-2xl" />
              <Skeleton className="h-4 w-3/4" />
            </li>
          ))}
        </ul>
      ) : null}

      {files && files.items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-brand-line bg-white px-4 py-12 text-center text-sm text-muted-foreground">
          <ImageIcon aria-hidden="true" className="size-6 text-brand" />
          No hay imágenes con estos filtros.
        </div>
      ) : null}

      {files && files.items.length > 0 ? (
        <ul
          aria-label="Imágenes de la tienda"
          aria-busy={loading}
          className={`grid grid-cols-2 gap-4 transition-opacity sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 ${loading ? "opacity-60" : ""}`}
        >
          {files.items.map((file) => (
            <ImageTile
              key={file.id}
              file={file}
              onOpen={() => setPreviewing(file)}
            />
          ))}
        </ul>
      ) : null}

      {files ? (
        <Pagination
          page={files.page}
          pageSize={files.pageSize}
          total={files.total}
          noun={{ one: "imagen", many: "imágenes" }}
          disabled={loading}
          onPage={setPage}
        />
      ) : null}

      <PreviewDialog
        file={previewing}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewing(null);
          }
        }}
      />

      {storeId ? (
        <AddImagesDialog
          open={adding}
          storeId={storeId}
          full={storageFull}
          onOpenChange={setAdding}
          onUploaded={() => {
            reload();
            reloadUsage();
          }}
        />
      ) : null}
    </section>
  );
}
