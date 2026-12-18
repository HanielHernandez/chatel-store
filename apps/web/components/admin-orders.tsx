"use client";

import { Eye } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  type Column,
  DataTable,
  Pagination,
} from "@/components/dashboard/data-table";
import {
  allValue,
  FilterPills,
  SearchField,
  Toolbar,
} from "@/components/dashboard/filters";
import { PageHeader } from "@/components/dashboard/page-header";
import {
  StoreFilter,
  useStoreOptions,
} from "@/components/dashboard/store-filter";
import {
  useDebounced,
  usePagedList,
} from "@/components/dashboard/use-paged-list";
import { OrderStatusBadge, OrderTotals } from "@/components/order-parts";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  listAllOrders,
  type Order,
  type OrderStatus,
  orderStatusLabels,
  paymentMethodLabels,
} from "@/lib/orders";
import { formatProductPrice } from "@/lib/products";

const pageSize = 20;

type StatusFilter = OrderStatus | typeof allValue;

const statusOptions: { value: StatusFilter; label: string }[] = [
  { value: allValue, label: "Todos" },
  ...(Object.keys(orderStatusLabels) as OrderStatus[]).map((status) => ({
    value: status,
    label: orderStatusLabels[status],
  })),
];

const dateFormat = new Intl.DateTimeFormat("es-NI", {
  dateStyle: "medium",
  timeStyle: "short",
});

const fulfillmentLabel = (order: Order) =>
  order.fulfillment === "delivery" ? "A domicilio" : "Retiro";

/** Every store's orders, for admins. Each store moves its own orders. */
export function AdminOrders() {
  const { stores, error: storesError } = useStoreOptions(true);
  const [storeId, setStoreId] = useState<string>(allValue);
  const [status, setStatus] = useState<StatusFilter>(allValue);
  const [search, setSearch] = useState("");
  const query = useDebounced(search.trim());
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState<Order | null>(null);

  // A new search starts from the first page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the query changes.
  useEffect(() => {
    setPage(1);
  }, [query]);

  const load = useCallback(
    (nextPage: number) =>
      listAllOrders({
        page: nextPage,
        pageSize,
        storeId: storeId === allValue ? undefined : storeId,
        status: status === allValue ? undefined : status,
        q: query || undefined,
      }),
    [storeId, status, query],
  );
  const { result, loading, error } = usePagedList(
    load,
    page,
    "No se pudieron cargar los pedidos.",
  );

  const columns: Column<Order>[] = [
    {
      id: "order",
      header: "Pedido",
      cell: (order) => (
        <div className="tabular-nums">
          <p className="font-medium text-brand-ink">#{order.id.slice(0, 6)}</p>
          <p className="text-xs text-muted-foreground">
            <time dateTime={order.createdAt}>
              {dateFormat.format(new Date(order.createdAt))}
            </time>
          </p>
        </div>
      ),
    },
    { id: "store", header: "Tienda", cell: (order) => order.store.name },
    {
      id: "client",
      header: "Cliente",
      cell: (order) => (
        <div>
          <p>{order.contactName}</p>
          <p className="text-xs text-muted-foreground">{order.contactPhone}</p>
        </div>
      ),
    },
    { id: "fulfillment", header: "Entrega", cell: fulfillmentLabel },
    {
      id: "total",
      header: "Total",
      className: "text-right tabular-nums",
      cell: (order) => formatProductPrice(order.total, order.currency),
    },
    {
      id: "status",
      header: "Estado",
      cell: (order) => <OrderStatusBadge status={order.status} />,
    },
    {
      id: "actions",
      header: "Acciones",
      hideHeader: true,
      className: "w-14 text-right",
      cell: (order) => (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="rounded-full"
          aria-label={`Ver el pedido ${order.id.slice(0, 6)}`}
          onClick={() => setViewing(order)}
        >
          <Eye aria-hidden="true" />
        </Button>
      ),
    },
  ];

  const message = storesError ?? error;
  const filtered = storeId !== allValue || status !== allValue || query !== "";

  return (
    <section className="space-y-6">
      <PageHeader
        title="Pedidos"
        description="Los pedidos de todas las tiendas, incluidos los archivados."
      />
      <div className="space-y-4">
        <Toolbar>
          {stores ? (
            <StoreFilter
              stores={stores}
              value={storeId}
              withAll
              onChange={(value) => {
                setStoreId(value);
                setPage(1);
              }}
            />
          ) : null}
          <SearchField
            label="Buscar por cliente o teléfono"
            value={search}
            onChange={setSearch}
          />
        </Toolbar>
        <FilterPills
          label="Estado"
          value={status}
          options={statusOptions}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
        />
        {message ? (
          <p role="alert" className="text-sm text-destructive">
            {message}
          </p>
        ) : null}
        <DataTable
          label="Pedidos"
          columns={columns}
          rows={result?.items ?? null}
          rowKey={(order) => order.id}
          loading={loading && !message}
          empty={
            filtered
              ? "Ningún pedido coincide con este filtro."
              : "Todavía no hay pedidos."
          }
        />
        {result ? (
          <Pagination
            page={page}
            pageSize={pageSize}
            total={result.total}
            noun={{ one: "pedido", many: "pedidos" }}
            disabled={loading}
            onPage={setPage}
          />
        ) : null}
      </div>

      <Dialog
        open={viewing !== null}
        onOpenChange={(open) => {
          if (!open) {
            setViewing(null);
          }
        }}
      >
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          {viewing ? (
            <>
              <DialogHeader>
                <DialogTitle>Pedido #{viewing.id.slice(0, 6)}</DialogTitle>
                <DialogDescription>
                  {viewing.store.name} ·{" "}
                  {dateFormat.format(new Date(viewing.createdAt))}
                </DialogDescription>
              </DialogHeader>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="text-muted-foreground">Cliente</dt>
                <dd>{viewing.contactName}</dd>
                <dt className="text-muted-foreground">Teléfono</dt>
                <dd>{viewing.contactPhone}</dd>
                <dt className="text-muted-foreground">Entrega</dt>
                <dd>{fulfillmentLabel(viewing)}</dd>
                {viewing.paymentMethod ? (
                  <>
                    <dt className="text-muted-foreground">Pago</dt>
                    <dd>{paymentMethodLabels[viewing.paymentMethod]}</dd>
                  </>
                ) : null}
                {viewing.deliveryAddress ? (
                  <>
                    <dt className="text-muted-foreground">Dirección</dt>
                    <dd>{viewing.deliveryAddress}</dd>
                  </>
                ) : null}
                {viewing.notes ? (
                  <>
                    <dt className="text-muted-foreground">Notas</dt>
                    <dd className="whitespace-pre-line">{viewing.notes}</dd>
                  </>
                ) : null}
              </dl>
              <ul className="divide-y divide-brand-line border-y border-brand-line text-sm">
                {viewing.items.map((item) => (
                  <li
                    key={`${item.productId ?? item.name}`}
                    className="flex gap-3 py-2"
                  >
                    <span className="tabular-nums">{item.quantity}×</span>
                    <span className="min-w-0 flex-1">{item.name}</span>
                    <span className="tabular-nums">
                      {formatProductPrice(item.lineTotal, viewing.currency)}
                    </span>
                  </li>
                ))}
              </ul>
              <OrderTotals order={viewing} />
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
