"use client";

import { ImageIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import {
  type Column,
  DataTable,
  Pagination,
} from "@/components/dashboard/data-table";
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
import { UsageBar } from "@/components/plan-usage";
import {
  type FileUse,
  listStoreFiles,
  type StoreFileKind,
  type StoreFileRecord,
  type StoreFilesPage,
} from "@/lib/files";
import { formatBytes } from "@/lib/plans";
import { isAdminRole } from "@/lib/roles";
import { useSessionStore } from "@/lib/session";

const pageSize = 20;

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
  return new Date(value).toLocaleDateString("es-NI", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function UsedBy({ uses }: { uses: FileUse[] }) {
  if (uses.length === 0) {
    return <span className="text-muted-foreground">Sin usar</span>;
  }
  return (
    <ul className="space-y-1">
      {uses.map((use) =>
        use.type === "product" ? (
          <li key={use.id}>
            <Link
              href={`/dashboard/products/${use.id}/edit`}
              className="font-medium text-brand-ink underline-offset-4 hover:underline"
            >
              {use.name}
            </Link>
          </li>
        ) : (
          <li key={use.type}>
            {use.type === "logo" ? "Logo de la tienda" : "Banner de la tienda"}
          </li>
        ),
      )}
    </ul>
  );
}

/**
 * A store's images: each one's size and where it is shown, and how much of
 * the plan's storage they use. An owner sees their store; an admin picks one.
 */
export function StoreMedia() {
  const user = useSessionStore((state) => state.user);
  const admin = user ? isAdminRole(user.role) : false;
  const { stores, error: storesError } = useStoreOptions(admin);
  const [chosenStore, setChosenStore] = useState<string | null>(null);
  const storeId = chosenStore ?? stores?.[0]?.id ?? null;
  const [kind, setKind] = useState<KindFilter>(allValue);
  const [use, setUse] = useState<UseFilter>(allValue);
  const [page, setPage] = useState(1);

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
  const { result, loading, error } = usePagedList<StoreFileRecord>(
    storeId ? load : null,
    page,
    "No se pudieron cargar las imágenes.",
  );
  const files = result as StoreFilesPage | null;

  const columns: Column<StoreFileRecord>[] = [
    {
      id: "image",
      header: "Imagen",
      className: "w-20",
      cell: (file) => (
        <a
          href={file.url}
          target="_blank"
          rel="noreferrer"
          className="flex size-14 items-center justify-center overflow-hidden rounded-xl bg-brand-cream"
          aria-label={`Abrir imagen de ${kindLabels[file.kind].toLowerCase()}`}
        >
          {/* biome-ignore lint/performance/noImgElement: images come from the storage host */}
          <img
            src={file.url}
            alt=""
            loading="lazy"
            className="size-full object-cover"
          />
        </a>
      ),
    },
    {
      id: "kind",
      header: "Tipo",
      cell: (file) => kindLabels[file.kind],
    },
    {
      id: "size",
      header: "Peso",
      className: "text-right tabular-nums",
      cell: (file) => formatSize(file.bytes),
    },
    {
      id: "usedBy",
      header: "Dónde se usa",
      className: "whitespace-normal",
      cell: (file) => <UsedBy uses={file.usedBy} />,
    },
    {
      id: "createdAt",
      header: "Subida",
      cell: (file) => formatDate(file.createdAt),
    },
  ];

  const storeName =
    stores?.find((store) => store.id === storeId)?.name ?? "tu tienda";
  const message = storesError ?? error;

  return (
    <section className="space-y-6">
      <PageHeader
        title="Imágenes"
        description={`Las imágenes de ${storeName}: cuánto pesa cada una y dónde se muestra.`}
      />

      {stores && stores.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {admin
            ? "Todavía no hay tiendas."
            : "Creá tu tienda para ver sus imágenes."}
        </p>
      ) : null}

      {files ? (
        <div className="rounded-3xl border border-brand-line bg-white px-5 py-6 sm:px-7">
          <UsageBar
            label="Espacio de imágenes"
            used={files.storageBytes}
            limit={files.limitBytes}
            format={formatBytes}
            hint="Cuentan las imágenes que se muestran en productos activos o en borrador, el logo y el banner, y las subidas en el último día. Al eliminar un producto o quitarle una foto, ese espacio se libera."
          />
        </div>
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

      <DataTable
        label="Imágenes de la tienda"
        columns={columns}
        rows={files?.items ?? null}
        rowKey={(file) => file.id}
        loading={loading}
        empty={
          <span className="inline-flex items-center gap-2">
            <ImageIcon aria-hidden="true" className="size-4" />
            No hay imágenes con estos filtros.
          </span>
        }
      />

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
    </section>
  );
}
