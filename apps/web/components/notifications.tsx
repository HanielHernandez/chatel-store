"use client";

import { Bell, CircleAlert, CircleCheck, Info, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ApiRequestError } from "@/lib/api";
import {
  type AppNotification,
  describeNotification,
  listNotifications,
  listNotificationsAfter,
  markNotificationsRead,
  type NotificationText,
  notificationStreamUrl,
} from "@/lib/notifications";
import { isCustomerOnly } from "@/lib/roles";
import { useSessionStore } from "@/lib/session";
import { cn } from "@/lib/utils";

/** Polling when the live stream can't stay open. */
const fallbackPollMs = 15_000;
/** Stream errors in a row before falling back to polling. */
const maxStreamErrors = 3;
const toastMs = 7000;
const maxToasts = 3;
/** Notifications per page of the bell. */
const bellSize = 10;

type Listener = (notification: AppNotification) => void;

type Toast = NotificationText & { id: number };

type NotificationsValue = {
  /** True once someone is signed in; the bell hides otherwise. */
  enabled: boolean;
  items: AppNotification[];
  /** Older notifications exist; `loadMore` brings the next page. */
  hasMore: boolean;
  loadingMore: boolean;
  loadMore: () => void;
  unread: number;
  /** True while the live stream is open; screens can poll less then. */
  live: boolean;
  markAllRead: () => void;
  subscribe: (listener: Listener) => () => void;
};

const NotificationsContext = createContext<NotificationsValue | null>(null);

/**
 * Mounted once for the whole site (root layout), so moving between pages
 * keeps one stream. It waits for the session and starts over when the user
 * changes; signed out it does nothing.
 *
 * Keeps the signed-in user's notifications: the latest for the bell, a toast
 * for each new one, and every event (import progress included) for screens
 * that follow a job. New ones arrive over Server-Sent Events while the tab
 * is visible; if the stream keeps failing it polls instead. Nothing runs
 * while the tab is hidden, which keeps cheap phones and the API idle.
 */
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const userId = useSessionStore((state) => state.user?.id ?? null);
  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  const [items, setItems] = useState<AppNotification[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [unread, setUnread] = useState(0);
  const [live, setLive] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const listeners = useRef(new Set<Listener>());
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const loadingMoreRef = useRef(false);
  const cursor = useRef<number | null>(null);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const receive = useCallback(
    (notification: AppNotification, toast: boolean) => {
      if (cursor.current !== null && notification.id <= cursor.current) {
        return;
      }
      cursor.current = notification.id;
      for (const listener of listeners.current) {
        listener(notification);
      }
      const described = describeNotification(notification);
      if (!described) {
        return;
      }
      setItems((current) =>
        // Kept whole: the bell's history only grows while the page is open.
        [notification, ...current.filter((n) => n.id !== notification.id)].sort(
          (a, b) => b.id - a.id,
        ),
      );
      if (!notification.read) {
        setUnread((current) => current + 1);
      }
      // Already looking at it: the page itself shows the change.
      if (toast && pathRef.current !== described.href) {
        setToasts((current) =>
          [...current, { ...described, id: notification.id }].slice(-maxToasts),
        );
        setTimeout(() => dismiss(notification.id), toastMs);
      }
    },
    [dismiss],
  );

  useEffect(() => {
    // A new user (or none) starts from nothing.
    cursor.current = null;
    setItems([]);
    setHasMore(false);
    setUnread(0);
    setToasts([]);
    setLive(false);
    if (!userId) {
      return;
    }
    let stopped = false;
    let source: EventSource | null = null;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    let errors = 0;
    let polling = false;

    function closeStream() {
      source?.close();
      source = null;
      setLive(false);
    }

    function stopPolling() {
      clearTimeout(pollTimer);
      pollTimer = undefined;
    }

    async function catchUp(): Promise<boolean> {
      if (cursor.current === null) {
        return true;
      }
      try {
        const page = await listNotificationsAfter(cursor.current);
        for (const item of page.items) {
          receive(item, true);
        }
        setUnread(page.unread);
        return true;
      } catch (caught) {
        // Signed out: stop asking.
        return !(caught instanceof ApiRequestError && caught.status === 401);
      }
    }

    function poll() {
      stopPolling();
      pollTimer = setTimeout(async () => {
        if (stopped || document.hidden) {
          return;
        }
        if (await catchUp()) {
          poll();
        }
      }, fallbackPollMs);
    }

    function openStream() {
      if (stopped || document.hidden || source || cursor.current === null) {
        return;
      }
      if (polling || typeof EventSource === "undefined") {
        polling = true;
        poll();
        return;
      }
      const stream = new EventSource(notificationStreamUrl(cursor.current), {
        withCredentials: true,
      });
      source = stream;
      stream.addEventListener("ready", () => {
        errors = 0;
        setLive(true);
      });
      stream.addEventListener("notification", (event) => {
        try {
          receive(JSON.parse((event as MessageEvent<string>).data), true);
        } catch {
          // A malformed event is skipped; the next catch-up fetches it.
        }
      });
      stream.onerror = () => {
        setLive(false);
        errors += 1;
        // CLOSED: the server refused (signed out, or no SSE on the way).
        // Otherwise EventSource reconnects by itself after a few seconds.
        if (
          stream.readyState === EventSource.CLOSED ||
          errors >= maxStreamErrors
        ) {
          closeStream();
          polling = true;
          poll();
        }
      };
    }

    async function start() {
      try {
        const page = await listNotifications(bellSize);
        if (stopped) {
          return;
        }
        setItems(page.items);
        setHasMore(page.hasMore);
        setUnread(page.unread);
        cursor.current = page.lastId;
        openStream();
      } catch {
        // No notifications for now; the page works without them.
      }
    }

    function onVisibility() {
      if (document.hidden) {
        closeStream();
        stopPolling();
        return;
      }
      // Back on the tab: get what was missed, then listen again. Each
      // return gives the live stream another chance.
      polling = false;
      errors = 0;
      void catchUp().then((ok) => {
        if (ok) {
          openStream();
        }
      });
    }

    void start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisibility);
      closeStream();
      stopPolling();
    };
  }, [receive, userId]);

  const loadMore = useCallback(() => {
    const oldest = itemsRef.current.at(-1)?.id;
    if (oldest === undefined || loadingMoreRef.current) {
      return;
    }
    loadingMoreRef.current = true;
    setLoadingMore(true);
    void listNotifications(bellSize, oldest)
      .then((page) => {
        setItems((current) => {
          const known = new Set(current.map((item) => item.id));
          return [
            ...current,
            ...page.items.filter((item) => !known.has(item.id)),
          ].sort((a, b) => b.id - a.id);
        });
        setHasMore(page.hasMore);
      })
      .catch(() => {
        // The button stays; another tap tries again.
      })
      .finally(() => {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      });
  }, []);

  const markAllRead = useCallback(() => {
    const upTo = cursor.current ?? undefined;
    setUnread(0);
    setItems((current) => current.map((item) => ({ ...item, read: true })));
    void markNotificationsRead(upTo)
      .then((result) => setUnread(result.unread))
      .catch(() => {});
  }, []);

  const subscribe = useCallback((listener: Listener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  const value = useMemo(
    () => ({
      enabled: userId !== null,
      items,
      hasMore,
      loadingMore,
      loadMore,
      unread,
      live,
      markAllRead,
      subscribe,
    }),
    [
      userId,
      items,
      hasMore,
      loadingMore,
      loadMore,
      unread,
      live,
      markAllRead,
      subscribe,
    ],
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}
      <Toaster toasts={toasts} onDismiss={dismiss} />
    </NotificationsContext.Provider>
  );
}

/**
 * Calls `listener` for each new notification, import progress included.
 * Returns whether the live stream is open, so a screen can poll less.
 */
export function useNotificationEvents(listener: Listener): boolean {
  const context = useContext(NotificationsContext);
  const latest = useRef(listener);
  latest.current = listener;
  const subscribe = context?.subscribe;
  useEffect(() => {
    if (!subscribe) {
      return;
    }
    return subscribe((notification) => latest.current(notification));
  }, [subscribe]);
  return context?.live ?? false;
}

const toneIcon = {
  success: (
    <CircleCheck aria-hidden="true" className="size-5 text-emerald-600" />
  ),
  info: <Info aria-hidden="true" className="size-5 text-brand" />,
  error: <CircleAlert aria-hidden="true" className="size-5 text-destructive" />,
};

function Toaster({
  toasts,
  onDismiss,
}: {
  toasts: Toast[];
  onDismiss: (id: number) => void;
}) {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 bottom-3 z-50 flex flex-col items-end gap-2 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-96"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className="pointer-events-auto flex w-full gap-3 rounded-2xl border border-brand-line bg-white p-4 shadow-[0_10px_30px_rgba(38,58,53,0.16)]"
        >
          <span className="shrink-0 pt-0.5">{toneIcon[toast.tone]}</span>
          <Link
            href={toast.href}
            onClick={() => onDismiss(toast.id)}
            className="min-w-0 flex-1 space-y-0.5"
          >
            <p className="font-medium text-brand-ink">{toast.title}</p>
            <p className="text-sm text-muted-foreground">{toast.body}</p>
          </Link>
          <button
            type="button"
            aria-label="Cerrar aviso"
            onClick={() => onDismiss(toast.id)}
            className="-m-1 size-8 shrink-0 rounded-full p-1.5 text-muted-foreground hover:bg-brand-cream hover:text-brand-ink"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
      ))}
    </div>
  );
}

function timeAgo(value: string): string {
  const seconds = Math.round((new Date(value).getTime() - Date.now()) / 1000);
  const format = new Intl.RelativeTimeFormat("es-NI", { numeric: "auto" });
  const abs = Math.abs(seconds);
  if (abs < 60) {
    return "hace un momento";
  }
  if (abs < 3600) {
    return format.format(Math.round(seconds / 60), "minute");
  }
  if (abs < 86_400) {
    return format.format(Math.round(seconds / 3600), "hour");
  }
  return format.format(Math.round(seconds / 86_400), "day");
}

/**
 * The bell: unread count, and the latest notifications when opened. `dark`
 * sits on the dashboard's dark sidebar and header, `light` on the site's
 * white header.
 */
export function NotificationBell({
  className,
  tone = "dark",
}: {
  className?: string;
  tone?: "dark" | "light";
}) {
  const context = useContext(NotificationsContext);
  const role = useSessionStore((state) => state.user?.role);
  if (!context?.enabled) {
    return null;
  }
  const { items, unread, markAllRead, hasMore, loadingMore, loadMore } =
    context;
  const label =
    unread > 0 ? `Notificaciones, ${unread} sin leer` : "Notificaciones";

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open && unread > 0) {
          markAllRead();
        }
      }}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={label}
                  className={cn(
                    "relative size-10",
                    tone === "dark"
                      ? "text-white hover:bg-white/10 hover:text-white"
                      : "rounded-full bg-primary text-primary-foreground hover:bg-primary/80 hover:text-primary-foreground",
                    className,
                  )}
                />
              }
            />
          }
        >
          <Bell
            className={cn(
              "size-5",
              tone === "dark" ? "text-primary" : "text-primary-foreground",
            )}
          />
          {unread > 0 ? (
            <span
              className={cn(
                "absolute flex min-w-4.5 items-center justify-center rounded-full bg-brand-peach px-1 text-[11px] leading-4.5 font-semibold text-brand-ink",
                tone === "dark"
                  ? "top-1 right-1"
                  : "-top-1.5 -right-1.5 border-2 border-white",
              )}
            >
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </TooltipTrigger>
        <TooltipContent side="bottom">Notificaciones</TooltipContent>
      </Tooltip>
      <DropdownMenuContent
        align="end"
        className="max-h-[70vh] w-[min(22rem,calc(100vw-1.5rem))] overflow-y-auto p-0"
      >
        <p className="border-b border-brand-line px-4 py-3 font-medium text-brand-ink">
          Notificaciones
        </p>
        {items.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">
            {isCustomerOnly(role)
              ? "Sin novedades por ahora. Te avisamos aquí cuando una tienda acepte, confirme o tenga listo tu pedido."
              : "Sin novedades por ahora. Te avisamos aquí cuando una importación termine, cambie el estado de tu tienda o una tienda actualice tus pedidos."}
          </p>
        ) : (
          <ul className="divide-y divide-brand-line">
            {items.map((item) => {
              const described = describeNotification(item);
              if (!described) {
                return null;
              }
              return (
                <li key={item.id}>
                  <Link
                    href={described.href}
                    className="flex gap-3 px-4 py-3 hover:bg-brand-cream"
                  >
                    <span className="shrink-0 pt-0.5">
                      {toneIcon[described.tone]}
                    </span>
                    <span className="min-w-0 space-y-0.5">
                      <span className="block text-sm font-medium text-brand-ink">
                        {described.title}
                      </span>
                      <span className="block text-sm text-muted-foreground">
                        {described.body}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {timeAgo(item.createdAt)}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {hasMore ? (
          <div className="border-t border-brand-line p-2">
            <Button
              type="button"
              variant="ghost"
              className="w-full rounded-xl text-brand"
              disabled={loadingMore}
              onClick={loadMore}
            >
              {loadingMore ? "Cargando…" : "Cargar más notificaciones"}
            </Button>
          </div>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
