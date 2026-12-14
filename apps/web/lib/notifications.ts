import { apiRequest, apiUrl } from "@/lib/api";

export type NotificationType =
  | "import_progress"
  | "import_review"
  | "import_failed"
  | "import_completed"
  | "store_status";

export type AppNotification = {
  id: number;
  type: NotificationType;
  storeId: string | null;
  importJobId: string | null;
  data: Record<string, unknown>;
  createdAt: string;
  read: boolean;
};

export type NotificationPage = {
  items: AppNotification[];
  unread: number;
  lastId: number;
};

/** The bell's latest notifications, newest first. */
export function listNotifications(limit = 15): Promise<NotificationPage> {
  return apiRequest<NotificationPage>(`/api/notifications?limit=${limit}`);
}

/** Notifications after `after`, oldest first: the polling fallback. */
export function listNotificationsAfter(
  after: number,
): Promise<NotificationPage> {
  return apiRequest<NotificationPage>(
    `/api/notifications?after=${after}&limit=50`,
  );
}

export function markNotificationsRead(
  upTo?: number,
): Promise<{ unread: number }> {
  return apiRequest<{ unread: number }>("/api/notifications/read", {
    method: "POST",
    body: JSON.stringify(upTo === undefined ? {} : { upTo }),
  });
}

/** The live stream's URL; EventSource adds Last-Event-ID on reconnects. */
export function notificationStreamUrl(after: number): string {
  return `${apiUrl}/api/notifications/stream?after=${after}`;
}

export type NotificationText = {
  title: string;
  body: string;
  href: string;
  tone: "success" | "info" | "error";
};

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function products(n: number): string {
  return `${n.toLocaleString("es-NI")} ${n === 1 ? "producto" : "productos"}`;
}

/** How a notification reads in Spanish, or null for live-only ones. */
export function describeNotification(
  notification: AppNotification,
): NotificationText | null {
  const { data } = notification;
  const file = text(data.filename);
  const fileLabel = file ? `"${file}"` : "Tu archivo";
  const jobHref = notification.importJobId
    ? `/dashboard/products/import/${notification.importJobId}`
    : "/dashboard/products/import";
  const storeName = text(data.storeName) ?? "Tu tienda";

  switch (notification.type) {
    case "import_review": {
      const total = count(data.totalItems);
      return {
        title: "Importación lista para revisar",
        body:
          total > 0
            ? `${fileLabel}: encontramos ${products(total)}. Revisalos y confirmá para guardarlos.`
            : `${fileLabel}: no encontramos productos. Revisá el archivo.`,
        href: jobHref,
        tone: "info",
      };
    }
    case "import_failed":
      return {
        title: "No pudimos leer tu archivo",
        body: `${fileLabel}: ${text(data.error) ?? "probá procesarlo de nuevo."}`,
        href: jobHref,
        tone: "error",
      };
    case "import_completed": {
      const result =
        data.result && typeof data.result === "object"
          ? (data.result as Record<string, unknown>)
          : {};
      const saved = count(result.created) + count(result.updated);
      const draft = data.storeStatus === "DRAFT";
      return {
        title: "Productos guardados",
        body: `${saved > 0 ? `Guardamos ${products(saved)} de ${fileLabel} en tu catálogo.` : `No se guardó ningún producto de ${fileLabel}.`}${draft && saved > 0 ? " Tu tienda sigue en borrador: publicala para que los clientes la vean." : ""}`,
        href: draft && saved > 0 ? "/dashboard/store" : "/dashboard/products",
        tone: "success",
      };
    }
    case "store_status": {
      const status = data.status;
      if (status === "ACTIVE") {
        return data.from === "DRAFT"
          ? {
              title: "Tu tienda está publicada",
              body: `${storeName} ya aparece en Chatel.`,
              href: "/dashboard/store",
              tone: "success",
            }
          : {
              title: "Tu tienda está activa de nuevo",
              body: `${storeName} vuelve a aparecer en Chatel.`,
              href: "/dashboard/store",
              tone: "success",
            };
      }
      if (status === "SUSPENDED") {
        return {
          title: "Tu tienda fue suspendida",
          body: data.forPayment
            ? `${storeName} no aparece porque tu plan venció. Renovalo para reactivarla.`
            : `${storeName} no aparece en Chatel.${text(data.reason) ? ` Motivo: ${text(data.reason)}` : ""}`,
          href: data.forPayment ? "/dashboard/usage" : "/dashboard/store",
          tone: "error",
        };
      }
      if (status === "CLOSED") {
        return {
          title: "Tu tienda fue cerrada",
          body: `${storeName} ya no aparece en Chatel.`,
          href: "/dashboard/store",
          tone: "error",
        };
      }
      return {
        title: "Tu tienda pasó a borrador",
        body: `${storeName} no aparece en Chatel hasta que la publiques.`,
        href: "/dashboard/store",
        tone: "info",
      };
    }
    default:
      return null;
  }
}
