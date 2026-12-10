"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { InviteOwnerDialog } from "@/components/invite-owner-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  listStores,
  type PageResult,
  type StoreListQuery,
  type StoreRecord,
} from "@/lib/catalog";

const pageSize = 10;

const statusLabels: Record<string, string> = {
  DRAFT: "Borrador",
  ACTIVE: "Activa",
  SUSPENDED: "Suspendida",
  CLOSED: "Cerrada",
};

export function StoresManager() {
  const [list, setList] = useState<PageResult<StoreRecord> | null>(null);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<StoreListQuery["sort"]>("order");
  const [order, setOrder] = useState<StoreListQuery["order"]>("asc");

  useEffect(() => {
    let active = true;
    setLoading(true);

    listStores({ page, pageSize, sort, order })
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
  }, [order, page, sort]);

  function toggleSort(next: "name" | "order") {
    setPage(1);
    if (sort === next) {
      setOrder((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }
    setSort(next);
    setOrder("asc");
  }

  const total = list?.total ?? 0;
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-4xl">Tiendas</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Invitá a un dueño para que cree su tienda.
          </p>
        </div>
        <InviteOwnerDialog />
      </div>

      <Card className="border-brand-line">
        <CardHeader>
          <CardTitle>Listado</CardTitle>
          <CardDescription>
            {loading && !list
              ? "Cargando tiendas…"
              : `${from}–${to} de ${total}`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {listError ? (
            <p role="alert" className="mb-4 text-sm text-destructive">
              {listError}
            </p>
          ) : null}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead
                  aria-sort={sort === "name" ? sortState(order) : "none"}
                >
                  <SortButton
                    label="Tienda"
                    active={sort === "name"}
                    order={order}
                    onClick={() => toggleSort("name")}
                  />
                </TableHead>
                <TableHead>Categoría</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Teléfono</TableHead>
                <TableHead>Correo</TableHead>
                <TableHead>Dirección</TableHead>
                <TableHead
                  aria-sort={sort === "order" ? sortState(order) : "none"}
                >
                  <SortButton
                    label="Orden"
                    active={sort === "order"}
                    order={order}
                    onClick={() => toggleSort("order")}
                  />
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list && list.items.length > 0 ? (
                list.items.map((store) => (
                  <TableRow key={store.id}>
                    <TableCell className="whitespace-normal">
                      <Link
                        href={`/stores/${store.slug}`}
                        className="font-medium hover:text-brand"
                      >
                        {store.name}
                      </Link>
                      <p className="max-w-xs truncate text-muted-foreground">
                        {store.description}
                      </p>
                    </TableCell>
                    <TableCell>{store.category.name}</TableCell>
                    <TableCell>
                      <Badge variant="outline">
                        {statusLabels[store.status] ?? store.status}
                      </Badge>
                    </TableCell>
                    <TableCell>{store.phone}</TableCell>
                    <TableCell>{store.email}</TableCell>
                    <TableCell className="max-w-56 whitespace-normal">
                      {store.address}
                    </TableCell>
                    <TableCell>{store.sortOrder}</TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={7} className="h-24 text-center">
                    {loading ? "Cargando tiendas…" : "Todavía no hay tiendas."}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          <div className="mt-4 flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={page <= 1 || loading}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Anterior
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={loading || page * pageSize >= total}
              onClick={() => setPage((current) => current + 1)}
            >
              Siguiente
            </Button>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}

function sortState(order: "asc" | "desc"): "ascending" | "descending" {
  return order === "asc" ? "ascending" : "descending";
}

function SortButton({
  label,
  active,
  order,
  onClick,
}: {
  label: string;
  active: boolean;
  order: "asc" | "desc";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 font-medium"
      onClick={onClick}
    >
      {label}
      {active ? (
        <span aria-hidden="true">{order === "asc" ? "↑" : "↓"}</span>
      ) : null}
    </button>
  );
}
