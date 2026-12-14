"use client";

import { Rocket } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useNotificationEvents } from "@/components/notifications";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiRequestError } from "@/lib/api";
import { listMyStores, type StoreRecord, setStoreStatus } from "@/lib/catalog";

/** A draft store's state, with the button that takes it live. */
function DraftNotice({
  store,
  onPublished,
}: {
  store: StoreRecord;
  onPublished: (store: StoreRecord) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsProducts, setNeedsProducts] = useState(false);

  async function publish() {
    setPending(true);
    setError(null);
    setNeedsProducts(false);
    try {
      const saved = await setStoreStatus(store.id, { status: "ACTIVE" });
      setConfirming(false);
      onPublished(saved);
    } catch (caught) {
      if (
        caught instanceof ApiRequestError &&
        caught.code === "STORE_HAS_NO_PRODUCTS"
      ) {
        setNeedsProducts(true);
        setError(
          "Para publicar tu tienda necesitás al menos un producto activo con precio.",
        );
        return;
      }
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo publicar la tienda.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <div role="status">
        <p className="font-semibold">{store.name} está en borrador</p>
        <p>
          Todavía no se ve en Chatel. Cuando tus datos estén listos y tengas al
          menos un producto activo con precio, publicala.
        </p>
      </div>
      <Button
        type="button"
        className="h-10 rounded-full px-5"
        onClick={() => {
          setError(null);
          setConfirming(true);
        }}
      >
        <Rocket aria-hidden="true" />
        Publicar mi tienda
      </Button>
      <Dialog
        open={confirming}
        onOpenChange={(open) => {
          if (!pending) {
            setConfirming(open);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Publicar tu tienda?</DialogTitle>
            <DialogDescription>
              Cualquier persona podrá ver {store.name} y sus productos activos,
              y enviarte pedidos.
            </DialogDescription>
          </DialogHeader>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}{" "}
              {needsProducts ? (
                <Link
                  href="/dashboard/products"
                  className="font-semibold underline underline-offset-2"
                >
                  Ir a mis productos
                </Link>
              ) : null}
            </p>
          ) : null}
          <div className="mt-4 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              disabled={pending}
              onClick={() => setConfirming(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              className="rounded-full"
              disabled={pending}
              onClick={() => void publish()}
            >
              {pending ? "Publicando…" : "Publicar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * Tells an owner whether their store is public, and lets them publish a
 * draft. An active store shows a link to its page.
 */
export function StoreStatusNotice({
  store,
  onPublished,
}: {
  store: StoreRecord;
  onPublished: (store: StoreRecord) => void;
}) {
  if (store.status === "DRAFT") {
    return <DraftNotice store={store} onPublished={onPublished} />;
  }

  if (store.status === "ACTIVE") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
        <p role="status" className="font-semibold">
          {store.name} está en vivo
        </p>
        <Link
          href={`/stores/${store.slug}`}
          className={buttonVariants({
            variant: "outline",
            className: "h-10 rounded-full bg-white px-5",
          })}
        >
          Ver mi tienda
        </Link>
      </div>
    );
  }

  const suspended = store.status === "SUSPENDED";

  return (
    <div
      role="status"
      className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
    >
      <p className="font-semibold">
        {store.name} está {suspended ? "suspendida" : "cerrada"}
      </p>
      <p>
        No se ve en Chatel ni recibe pedidos nuevos.
        {suspended && store.suspendedForPayment
          ? " El plan venció: vuelve a estar visible en cuanto se registre el pago de la renovación. No se borró nada."
          : suspended && store.statusReason
            ? ` Motivo: ${store.statusReason}`
            : ""}
      </p>
      {suspended && store.suspendedForPayment ? (
        <Link
          href="/dashboard/usage"
          className="mt-1 inline-block font-semibold underline underline-offset-2"
        >
          Ver mi plan
        </Link>
      ) : null}
    </div>
  );
}

/** The notices for every store the signed-in owner has. */
export function OwnerStoreNotices() {
  const [stores, setStores] = useState<StoreRecord[]>([]);

  const load = useCallback(async () => {
    try {
      return await listMyStores();
    } catch {
      // The dashboard works without the notice.
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    void load().then((items) => {
      if (active && items) {
        setStores(items);
      }
    });
    return () => {
      active = false;
    };
  }, [load]);

  // Published, suspended or reactivated elsewhere (an admin, the plan
  // cron): show the new status without a reload.
  useNotificationEvents((notification) => {
    if (notification.type === "store_status") {
      void load().then((items) => {
        if (items) {
          setStores(items);
        }
      });
    }
  });

  return stores.map((store) => (
    <StoreStatusNotice
      key={store.id}
      store={store}
      onPublished={(saved) =>
        setStores((current) =>
          current.map((item) => (item.id === saved.id ? saved : item)),
        )
      }
    />
  ));
}
