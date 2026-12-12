"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  type Column,
  DataTable,
  Pagination,
} from "@/components/dashboard/data-table";
import { allValue, FilterPills } from "@/components/dashboard/filters";
import { PageHeader } from "@/components/dashboard/page-header";
import { InviteOwnerDialog } from "@/components/invite-owner-dialog";
import {
  type StoreStatusChange,
  StoreStatusDialog,
  StoreStatusMenu,
} from "@/components/store-status-actions";
import { Badge } from "@/components/ui/badge";
import {
  listStores,
  type PageResult,
  type StoreListQuery,
  type StoreRecord,
  type StoreStatus,
} from "@/lib/catalog";

const pageSize = 10;

const statusLabels: Record<StoreStatus, string> = {
  DRAFT: "Borrador",
  ACTIVE: "Activa",
  SUSPENDED: "Suspendida",
  CLOSED: "Cerrada",
};

const statusTone: Record<StoreStatus, string> = {
  DRAFT: "border-amber-200 bg-amber-50 text-amber-900",
  ACTIVE: "border-emerald-200 bg-emerald-50 text-emerald-800",
  SUSPENDED: "border-red-200 bg-red-50 text-red-800",
  CLOSED: "border-border bg-muted text-muted-foreground",
};

type StatusFilter = StoreStatus | typeof allValue;

const statusOptions: { value: StatusFilter; label: string }[] = [
  { value: allValue, label: "Todas" },
  { value: "DRAFT", label: "Borradores" },
  { value: "ACTIVE", label: "Activas" },
  { value: "SUSPENDED", label: "Suspendidas" },
  { value: "CLOSED", label: "Cerradas" },
];

export function StoresManager() {
  const [list, setList] = useState<PageResult<StoreRecord> | null>(null);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<StoreListQuery["sort"]>("order");
  const [order, setOrder] = useState<StoreListQuery["order"]>("asc");

  const [status, setStatus] = useState<StatusFilter>(allValue);
  const [change, setChange] = useState<StoreStatusChange | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // reloadKey re-runs this after a store is approved or suspended.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey only re-runs the effect.
  useEffect(() => {
    let active = true;
    setLoading(true);

    listStores({
      page,
      pageSize,
      sort,
      order,
      status: status === allValue ? undefined : status,
    })
      .then((result) => {
        if (!active) {
          return;
        }
        setList(result);
        setListError(null);
        if (result.total > 0 && result.items.length === 0 && page > 1) {
          setPage(1);
        }
      })
      .catch((caught) => {
        if (active) {
          setListError(
            caught instanceof Error
              ? caught.message
              : "No se pudieron cargar las tiendas.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [order, page, sort, status, reloadKey]);

  function toggleSort(next: "name" | "order") {
    setPage(1);
    if (sort === next) {
      setOrder((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }
    setSort(next);
    setOrder("asc");
  }

  const columns: Column<StoreRecord>[] = [
    {
      id: "name",
      header: "Tienda",
      sort: {
        direction: sort === "name" ? order : null,
        onToggle: () => toggleSort("name"),
      },
      cell: (store) => (
        <div className="max-w-64">
          {store.status === "ACTIVE" || store.status === "SUSPENDED" ? (
            <Link
              href={`/stores/${store.slug}`}
              className="block truncate font-medium text-brand-ink underline-offset-4 hover:underline"
            >
              {store.name}
            </Link>
          ) : (
            <p className="truncate font-medium text-brand-ink">{store.name}</p>
          )}
          <p className="truncate text-xs text-muted-foreground">
            {store.description}
          </p>
        </div>
      ),
    },
    {
      id: "category",
      header: "Categoría",
      cell: (store) => store.category.name,
    },
    {
      id: "status",
      header: "Estado",
      cell: (store) => (
        <div className="space-y-1">
          <Badge variant="outline" className={statusTone[store.status]}>
            {statusLabels[store.status]}
          </Badge>
          {store.statusReason ? (
            <p className="max-w-52 text-xs whitespace-normal text-muted-foreground">
              {store.statusReason}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      id: "contact",
      header: "Contacto",
      cell: (store) => (
        <div>
          <p>{store.email}</p>
          <p className="text-xs text-muted-foreground">{store.phone}</p>
        </div>
      ),
    },
    {
      id: "address",
      header: "Dirección",
      className: "min-w-48 whitespace-normal",
      cell: (store) => store.address ?? "—",
    },
    {
      id: "order",
      header: "Orden",
      className: "text-right tabular-nums",
      sort: {
        direction: sort === "order" ? order : null,
        onToggle: () => toggleSort("order"),
      },
      cell: (store) => store.sortOrder,
    },
    {
      id: "actions",
      header: "Acciones",
      hideHeader: true,
      className: "w-14 text-right",
      cell: (store) => (
        <StoreStatusMenu store={store} onPick={(next) => setChange(next)} />
      ),
    },
  ];

  return (
    <section className="space-y-6">
      <PageHeader
        title="Tiendas"
        description="Invitá a un dueño para que cree y publique su tienda."
        actions={<InviteOwnerDialog />}
      />
      <FilterPills
        label="Estado"
        value={status}
        options={statusOptions}
        onChange={(value) => {
          setStatus(value);
          setPage(1);
        }}
      />
      {listError ? (
        <p role="alert" className="text-sm text-destructive">
          {listError}
        </p>
      ) : null}
      <DataTable
        label="Tiendas"
        columns={columns}
        rows={list?.items ?? null}
        rowKey={(store) => store.id}
        loading={loading}
        empty={
          status === allValue
            ? "Todavía no hay tiendas."
            : "Ninguna tienda tiene este estado."
        }
      />
      {list ? (
        <Pagination
          page={page}
          pageSize={pageSize}
          total={list.total}
          noun={{ one: "tienda", many: "tiendas" }}
          disabled={loading}
          onPage={setPage}
        />
      ) : null}
      <StoreStatusDialog
        change={change}
        onClose={() => setChange(null)}
        onSaved={() => {
          setChange(null);
          setReloadKey((key) => key + 1);
        }}
      />
    </section>
  );
}
