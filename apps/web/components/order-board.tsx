"use client";

import {
  Archive,
  Bike,
  Check,
  ChevronRight,
  Clock,
  RefreshCw,
  Search,
  Store,
  X,
} from "lucide-react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useNotificationEvents } from "@/components/notifications";
import { OrderDetailDialog } from "@/components/order-detail-dialog";
import { OrderPricingDialog } from "@/components/order-pricing-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiRequestError } from "@/lib/api";
import {
  archiveCompletedOrders,
  getOrder,
  listStoreOrders,
  type Order,
  type OrderPricingInput,
  type OrderStatus,
  orderStatusLabels,
  paymentMethodLabels,
  storeOrderMoves,
  updateOrderPricing,
  updateOrderStatus,
} from "@/lib/orders";
import { formatProductPrice } from "@/lib/products";
import { cn } from "@/lib/utils";

const pageSize = 20;
/** How often the board looks for new orders while the tab is visible. */
const pollInterval = 30_000;

const columns: OrderStatus[] = [
  "pending",
  "accepted",
  "ready",
  "completed",
  "rejected",
  "cancelled",
];

/** Colour of each column: a dot and a tinted lane, so status never relies on text alone. */
const lane: Record<
  OrderStatus,
  { dot: string; tint: string; hint: string; empty: string }
> = {
  pending: {
    dot: "bg-amber-500",
    tint: "bg-amber-50/70",
    hint: "Esperan tu respuesta",
    empty: "No hay pedidos nuevos.",
  },
  accepted: {
    dot: "bg-sky-500",
    tint: "bg-sky-50/70",
    hint: "En preparación",
    empty: "Ningún pedido en preparación.",
  },
  ready: {
    dot: "bg-emerald-500",
    tint: "bg-emerald-50/70",
    hint: "Esperan al cliente",
    empty: "Ningún pedido listo.",
  },
  completed: {
    dot: "bg-brand",
    tint: "bg-orange-50/70",
    hint: "Entregados",
    empty: "Aún no completaste pedidos.",
  },
  rejected: {
    dot: "bg-red-500",
    tint: "bg-red-50/60",
    hint: "Los rechazaste",
    empty: "Sin pedidos rechazados.",
  },
  cancelled: {
    dot: "bg-stone-400",
    tint: "bg-stone-100/80",
    hint: "Los canceló el cliente",
    empty: "Sin pedidos cancelados.",
  },
};

/** What the button that moves a card to a status says. */
const moveLabel: Partial<Record<OrderStatus, string>> = {
  accepted: "Aceptar",
  rejected: "Rechazar",
  ready: "Marcar listo",
  completed: "Completar",
};

type Column = {
  items: Order[];
  total: number;
  page: number;
  loading: boolean;
};

type Board = Record<OrderStatus, Column>;

const emptyColumn: Column = { items: [], total: 0, page: 0, loading: true };

function emptyBoard(): Board {
  return Object.fromEntries(
    columns.map((status) => [status, { ...emptyColumn }]),
  ) as Board;
}

function messageFrom(caught: unknown, fallback: string) {
  return caught instanceof Error ? caught.message : fallback;
}

function timeAgo(iso: string): string {
  const minutes = Math.max(
    0,
    Math.round((Date.now() - new Date(iso).getTime()) / 60_000),
  );
  if (minutes < 1) return "ahora";
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.round(hours / 24);
  return `hace ${days} d`;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

function OrderTicket({
  order,
  busy,
  dragging,
  onMove,
  onOpen,
  onDragStart,
  onDragEnd,
}: {
  order: Order;
  busy: boolean;
  dragging: boolean;
  onMove: (order: Order, status: OrderStatus) => void;
  onOpen: (order: Order) => void;
  onDragStart: (order: Order) => void;
  onDragEnd: () => void;
}) {
  const moves = storeOrderMoves[order.status];
  const movable = moves.length > 0;
  const units = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const visible = order.items.slice(0, 2);
  const hidden = order.items.length - visible.length;

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the "Detalle" button is the keyboard path to the same dialog
    <li
      draggable={movable && !busy}
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", order.id);
        event.dataTransfer.effectAllowed = "move";
        onDragStart(order);
      }}
      onDragEnd={onDragEnd}
      onClick={(event) => {
        // The buttons and links inside the ticket keep their own action.
        if ((event.target as HTMLElement).closest("button, a")) return;
        onOpen(order);
      }}
      className={cn(
        "group/ticket flex cursor-pointer flex-col gap-3 rounded-2xl border border-brand-line bg-white p-3.5 shadow-[0_1px_2px_rgb(38_58_53/0.06)] transition-[box-shadow,transform,opacity] duration-200 hover:shadow-[0_6px_18px_rgb(38_58_53/0.10)]",
        movable && "cursor-grab active:cursor-grabbing",
        dragging && "rotate-1 opacity-50",
        busy && "pointer-events-none opacity-60",
      )}
    >
      <div className="flex items-start gap-2.5">
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-cream text-xs font-semibold text-brand-ink ring-1 ring-brand-line"
        >
          {initials(order.contactName) || "?"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-brand-ink">
            {order.contactName}
          </p>
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <Clock aria-hidden="true" className="size-3" />
            <time dateTime={order.createdAt}>{timeAgo(order.createdAt)}</time>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">#{order.id.slice(0, 6)}</span>
          </p>
        </div>
        <span className="shrink-0 text-sm font-semibold text-brand tabular-nums">
          {formatProductPrice(order.total, order.currency)}
        </span>
      </div>

      <ul className="flex flex-col gap-1 text-[13px] text-brand-ink/90">
        {visible.map((item) => (
          <li
            key={`${item.productId ?? item.name}`}
            className="flex gap-2 leading-snug"
          >
            <span className="shrink-0 font-medium tabular-nums">
              {item.quantity}×
            </span>
            <span className="min-w-0 truncate">{item.name}</span>
          </li>
        ))}
        {hidden > 0 ? (
          <li className="text-xs text-muted-foreground">
            y {hidden} producto{hidden === 1 ? "" : "s"} más
          </li>
        ) : null}
      </ul>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          {order.fulfillment === "delivery" ? (
            <Bike aria-hidden="true" className="size-3.5" />
          ) : (
            <Store aria-hidden="true" className="size-3.5" />
          )}
          {order.fulfillment === "delivery" ? "A domicilio" : "Retiro"}
        </span>
        {order.paymentMethod ? (
          <span>{paymentMethodLabels[order.paymentMethod]}</span>
        ) : null}
        <span>
          {units} unidad{units === 1 ? "" : "es"}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {moves.map((status) => (
          <Button
            key={status}
            type="button"
            size="sm"
            variant={status === "rejected" ? "outline" : "default"}
            disabled={busy}
            className={cn(
              "h-8 rounded-full px-3",
              status === "rejected" &&
                "border-red-200 text-red-700 hover:bg-red-50",
            )}
            onClick={() => onMove(order, status)}
          >
            {status === "rejected" ? (
              <X aria-hidden data-icon="inline-start" />
            ) : (
              <Check aria-hidden data-icon="inline-start" />
            )}
            {moveLabel[status]}
          </Button>
        ))}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-haspopup="dialog"
          className="ml-auto h-8 rounded-full px-2.5 text-muted-foreground"
          onClick={() => onOpen(order)}
        >
          Detalle
          <ChevronRight aria-hidden data-icon="inline-end" />
        </Button>
      </div>
    </li>
  );
}

function BoardLane({
  status,
  column,
  dragged,
  busyIds,
  searching,
  onMove,
  onOpen,
  onDragStart,
  onDragEnd,
  onDrop,
  onMore,
  action,
}: {
  status: OrderStatus;
  column: Column;
  dragged: Order | null;
  busyIds: Set<string>;
  searching: boolean;
  onMove: (order: Order, status: OrderStatus) => void;
  onOpen: (order: Order) => void;
  onDragStart: (order: Order) => void;
  onDragEnd: () => void;
  onDrop: (status: OrderStatus) => void;
  onMore: (status: OrderStatus) => void;
  action?: ReactNode;
}) {
  const [over, setOver] = useState(false);
  const style = lane[status];
  const accepts =
    dragged !== null && storeOrderMoves[dragged.status].includes(status);
  const rejects = dragged !== null && !accepts && dragged.status !== status;

  return (
    <section
      aria-label={`${orderStatusLabels[status]}: ${column.total} pedidos`}
      onDragOver={(event) => {
        if (accepts) {
          event.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        if (accepts) onDrop(status);
      }}
      className={cn(
        "flex min-h-[calc(100dvh-17rem)] w-[85vw] max-w-80 shrink-0 snap-start flex-col rounded-3xl border border-brand-line/70 p-2.5 transition-[background-color,box-shadow,opacity] duration-200 sm:w-72",
        style.tint,
        accepts && "ring-2 ring-brand/40",
        over && "bg-brand-peach/25 ring-brand",
        rejects && "opacity-50",
      )}
    >
      <header className="flex items-center gap-2 px-1.5 pb-2.5 pt-1">
        <span
          aria-hidden="true"
          className={cn("size-2.5 rounded-full", style.dot)}
        />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold leading-tight text-brand-ink">
            {orderStatusLabels[status]}
          </h2>
          <p className="truncate text-xs text-muted-foreground">{style.hint}</p>
        </div>
        <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold tabular-nums text-brand-ink ring-1 ring-brand-line">
          {column.total}
        </span>
        {action}
      </header>

      <ul className="flex min-h-24 flex-1 flex-col gap-2.5 px-0.5 pb-1">
        {column.loading && column.items.length === 0
          ? [0, 1].map((key) => (
              <Skeleton key={key} className="h-32 w-full rounded-2xl" />
            ))
          : null}
        {column.items.map((order) => (
          <OrderTicket
            key={order.id}
            order={order}
            busy={busyIds.has(order.id)}
            dragging={dragged?.id === order.id}
            onMove={onMove}
            onOpen={onOpen}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />
        ))}
        {!column.loading && column.items.length === 0 ? (
          <li className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-brand-line px-3 py-6 text-center text-xs text-muted-foreground">
            {searching ? "Sin resultados para esa búsqueda." : style.empty}
          </li>
        ) : null}
        {column.items.length < column.total ? (
          <li>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={column.loading}
              className="w-full rounded-full text-muted-foreground"
              onClick={() => onMore(status)}
            >
              Ver {column.total - column.items.length} más
            </Button>
          </li>
        ) : null}
      </ul>
    </section>
  );
}

/** Kanban board of one store's orders: a lane per status, tickets that can be dragged along. */
export function OrderBoard({
  storeId,
  openOrderId = null,
}: {
  storeId: string;
  /** An order to open on load, from `/dashboard/orders/{id}`. */
  openOrderId?: string | null;
}) {
  const [board, setBoard] = useState<Board>(emptyBoard);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragged, setDragged] = useState<Order | null>(null);
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // A pending order the store is accepting: it confirms the total first.
  const [pricing, setPricing] = useState<Order | null>(null);
  const [pricingSaving, setPricingSaving] = useState(false);
  const [pricingError, setPricingError] = useState<string | null>(null);
  // The order whose detail is open; looked up in the board so it stays current.
  const [viewingId, setViewingId] = useState<string | null>(openOrderId);
  // The opened order when it is not in the board's loaded pages (a link).
  const [linked, setLinked] = useState<Order | null>(null);
  // Whether opening the detail added a history entry, so closing can undo it.
  const pushedDetail = useRef(false);

  function openDetail(id: string) {
    setViewingId(id);
    if (window.location.pathname !== `/dashboard/orders/${id}`) {
      window.history.pushState(null, "", `/dashboard/orders/${id}`);
      pushedDetail.current = true;
    }
  }

  function closeDetail() {
    setViewingId(null);
    if (pushedDetail.current) {
      pushedDetail.current = false;
      window.history.back();
    } else if (window.location.pathname !== "/dashboard/orders") {
      window.history.replaceState(null, "", "/dashboard/orders");
    }
  }

  // The browser's back and forward buttons open and close the detail.
  useEffect(() => {
    function onPop() {
      const match = /^\/dashboard\/orders\/([^/]+)\/?$/.exec(
        window.location.pathname,
      );
      pushedDetail.current = false;
      setViewingId(match?.[1] ? decodeURIComponent(match[1]) : null);
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // An order opened by link may be outside the pages the board loaded.
  useEffect(() => {
    if (!viewingId) {
      return;
    }
    let active = true;
    getOrder(viewingId)
      .then((order) => {
        if (active) setLinked(order);
      })
      .catch((caught) => {
        if (!active) return;
        setViewingId(null);
        setError(messageFrom(caught, "No se encontró ese pedido."));
        window.history.replaceState(null, "", "/dashboard/orders");
      });
    return () => {
      active = false;
    };
  }, [viewingId]);
  const generation = useRef(0);

  // Wait for the owner to stop typing before asking the API.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    const mine = ++generation.current;
    setBoard((current) => {
      const next = { ...current };
      for (const status of columns) {
        next[status] = { ...current[status], loading: true };
      }
      return next;
    });
    try {
      const pages = await Promise.all(
        columns.map((status) =>
          listStoreOrders(storeId, { status, q: query, pageSize }),
        ),
      );
      if (mine !== generation.current) return;
      const next = emptyBoard();
      columns.forEach((status, index) => {
        const page = pages[index];
        next[status] = {
          items: page?.items ?? [],
          total: page?.total ?? 0,
          page: 1,
          loading: false,
        };
      });
      setBoard(next);
      setError(null);
    } catch (caught) {
      if (mine !== generation.current) return;
      setError(messageFrom(caught, "No se pudieron cargar los pedidos."));
      setBoard((current) => {
        const next = { ...current };
        for (const status of columns) {
          next[status] = { ...current[status], loading: false };
        }
        return next;
      });
    }
  }, [storeId, query]);

  useEffect(() => {
    void load();
  }, [load]);

  // New orders always arrive as pending, so the board checks that lane every
  // so often and when the owner comes back to the tab, and adds the new ones
  // on top without reloading the rest.
  const boardRef = useRef(board);
  boardRef.current = board;
  const checkNewOrders = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    const lane = boardRef.current.pending;
    if (lane.loading) return;
    const mine = generation.current;
    try {
      const page = await listStoreOrders(storeId, {
        status: "pending",
        q: query,
        pageSize,
      });
      if (mine !== generation.current) return;
      const current = boardRef.current;
      const known = new Set(
        columns.flatMap((status) =>
          current[status].items.map((item) => item.id),
        ),
      );
      const fresh = page.items.filter((item) => !known.has(item.id));
      const added = fresh.length;
      if (added === 0 && page.total === current.pending.total) return;
      setBoard((latest) => {
        const seen = new Set(
          columns.flatMap((status) =>
            latest[status].items.map((item) => item.id),
          ),
        );
        return {
          ...latest,
          pending: {
            ...latest.pending,
            items: [
              ...fresh.filter((item) => !seen.has(item.id)),
              ...latest.pending.items,
            ],
            total: page.total,
          },
        };
      });
      if (added > 0) {
        setNotice(
          added === 1
            ? "Llegó un pedido nuevo."
            : `Llegaron ${added} pedidos nuevos.`,
        );
      }
    } catch {
      // The next check, or the Actualizar button, tries again.
    }
  }, [storeId, query]);

  useEffect(() => {
    const timer = setInterval(() => void checkNewOrders(), pollInterval);
    const onVisible = () => {
      if (document.visibilityState === "visible") void checkNewOrders();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [checkNewOrders]);

  // A new order's notification: check the pending lane right away.
  useNotificationEvents((notification) => {
    if (notification.type === "order_new" && notification.storeId === storeId) {
      void checkNewOrders();
    }
  });

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function loadMore(status: OrderStatus) {
    const column = board[status];
    setBoard((current) => ({
      ...current,
      [status]: { ...current[status], loading: true },
    }));
    try {
      const page = await listStoreOrders(storeId, {
        status,
        q: query,
        page: column.page + 1,
        pageSize,
      });
      setBoard((current) => {
        const known = new Set(current[status].items.map((item) => item.id));
        return {
          ...current,
          [status]: {
            items: [
              ...current[status].items,
              ...page.items.filter((item) => !known.has(item.id)),
            ],
            total: page.total,
            page: page.page,
            loading: false,
          },
        };
      });
    } catch (caught) {
      setError(messageFrom(caught, "No se pudieron cargar más pedidos."));
      setBoard((current) => ({
        ...current,
        [status]: { ...current[status], loading: false },
      }));
    }
  }

  function place(order: Order, status: OrderStatus, saved?: Order) {
    setBoard((current) => {
      const from = current[order.status];
      const to = current[status];
      return {
        ...current,
        [order.status]: {
          ...from,
          items: from.items.filter((item) => item.id !== order.id),
          total: Math.max(0, from.total - 1),
        },
        [status]: {
          ...to,
          items: [saved ?? { ...order, status }, ...to.items],
          total: to.total + 1,
        },
      };
    });
  }

  /** Accepting a pending order first asks the store to confirm its total. */
  function move(order: Order, status: OrderStatus) {
    if (order.status === "pending" && status === "accepted") {
      setDragged(null);
      setPricingError(null);
      setPricing(order);
      return;
    }
    void moveNow(order, status);
  }

  async function confirmAndAccept(order: Order, input: OrderPricingInput) {
    setPricingSaving(true);
    setPricingError(null);
    try {
      const priced = await updateOrderPricing(order.id, input);
      setPricing(null);
      await moveNow(priced, "accepted");
    } catch (caught) {
      setPricingError(
        caught instanceof ApiRequestError && caught.serverMessage
          ? caught.serverMessage
          : messageFrom(caught, "No se pudo guardar el total."),
      );
    } finally {
      setPricingSaving(false);
    }
  }

  async function moveNow(order: Order, status: OrderStatus) {
    setDragged(null);
    setError(null);
    setNotice(null);
    setBusyIds((ids) => new Set(ids).add(order.id));
    place(order, status);
    try {
      const saved = await updateOrderStatus(order.id, status);
      setBoard((current) => ({
        ...current,
        [status]: {
          ...current[status],
          items: current[status].items.map((item) =>
            item.id === saved.id ? saved : item,
          ),
        },
      }));
    } catch (caught) {
      // Put the ticket back where it was.
      place({ ...order, status }, order.status, order);
      setError(messageFrom(caught, "No se pudo mover el pedido."));
    } finally {
      setBusyIds((ids) => {
        const next = new Set(ids);
        next.delete(order.id);
        return next;
      });
    }
  }

  async function archiveCompleted() {
    setArchiving(true);
    setError(null);
    try {
      const { archived } = await archiveCompletedOrders(storeId);
      setConfirmArchive(false);
      setNotice(
        archived === 0
          ? "No había pedidos completados para archivar."
          : `${archived} pedido${archived === 1 ? "" : "s"} archivado${archived === 1 ? "" : "s"}.`,
      );
      await load();
    } catch (caught) {
      setError(messageFrom(caught, "No se pudieron archivar los pedidos."));
      setConfirmArchive(false);
    } finally {
      setArchiving(false);
    }
  }

  const completed = board.completed.total;
  const viewing =
    viewingId === null
      ? null
      : (columns
          .flatMap((status) => board[status].items)
          .find((item) => item.id === viewingId) ??
        (linked?.id === viewingId && linked.store.id === storeId
          ? linked
          : null));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1 sm:max-w-sm">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Buscar pedidos por cliente"
            placeholder="Buscar por nombre, teléfono o correo"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="h-10 rounded-full bg-white pl-9"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          className="h-10 rounded-full"
          disabled={refreshing}
          onClick={() => void refresh()}
        >
          <RefreshCw
            aria-hidden
            data-icon="inline-start"
            className={cn(refreshing && "animate-spin")}
          />
          Actualizar
        </Button>
      </div>

      <div aria-live="polite" className="min-h-5 text-sm">
        {error ? (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        ) : notice ? (
          <p className="text-brand-ink">{notice}</p>
        ) : null}
      </div>

      <div className="-mx-4 overflow-x-auto px-4 pb-4 pt-2 sm:-mx-6 sm:px-6">
        <div className="flex snap-x snap-mandatory items-stretch gap-3 sm:snap-none">
          {columns.map((status) => (
            <BoardLane
              key={status}
              status={status}
              column={board[status]}
              dragged={dragged}
              busyIds={busyIds}
              searching={query !== ""}
              onMove={(order, next) => move(order, next)}
              onOpen={(order) => openDetail(order.id)}
              onDragStart={setDragged}
              onDragEnd={() => setDragged(null)}
              onDrop={(next) => dragged && move(dragged, next)}
              onMore={(next) => void loadMore(next)}
              action={
                status === "completed" ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Archivar pedidos completados"
                    title="Archivar pedidos completados"
                    disabled={completed === 0}
                    className="size-8 rounded-full"
                    onClick={() => setConfirmArchive(true)}
                  >
                    <Archive aria-hidden />
                  </Button>
                ) : undefined
              }
            />
          ))}
        </div>
      </div>

      <OrderDetailDialog
        order={viewing}
        busy={viewing ? busyIds.has(viewing.id) : false}
        onClose={closeDetail}
        onMove={(order, status) => {
          closeDetail();
          move(order, status);
        }}
      />

      <OrderPricingDialog
        order={pricing}
        saving={pricingSaving}
        error={pricingError}
        onConfirm={(order, input) => void confirmAndAccept(order, input)}
        onClose={() => setPricing(null)}
      />

      <Dialog open={confirmArchive} onOpenChange={setConfirmArchive}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Archivar pedidos completados</DialogTitle>
            <DialogDescription>
              Se archivarán todos los pedidos completados de esta tienda y
              saldrán del tablero. Los clientes siguen viéndolos en su
              historial.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              disabled={archiving}
              onClick={() => setConfirmArchive(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              className="rounded-full"
              disabled={archiving}
              onClick={() => void archiveCompleted()}
            >
              {archiving ? "Archivando…" : "Archivar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
