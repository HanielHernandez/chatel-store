"use client";

import { Ban } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { StoreProfile } from "@/components/store-profile";
import { buttonVariants } from "@/components/ui/button";
import { ViewTracker } from "@/components/view-tracker";
import { ApiRequestError } from "@/lib/api";
import { getStoreBySlug, type StoreRecord } from "@/lib/catalog";

type SuspendedStore = { name: string; reason: string | null };

export function PublicStore({ slug }: { slug: string }) {
  const [store, setStore] = useState<StoreRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [suspended, setSuspended] = useState<SuspendedStore | null>(null);

  useEffect(() => {
    let active = true;

    getStoreBySlug(slug)
      .then((next) => {
        if (active) {
          setStore(next);
          setError(null);
          document.title = `${next.name} · Chatel`;
        }
      })
      .catch((caught) => {
        if (!active) {
          return;
        }
        if (
          caught instanceof ApiRequestError &&
          caught.code === "STORE_SUSPENDED"
        ) {
          setSuspended(caught.details as SuspendedStore);
        } else {
          setError(
            caught instanceof Error
              ? caught.message
              : "No se encontró la tienda.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, [slug]);

  if (suspended) {
    return (
      <section className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 rounded-3xl border border-brand-line bg-white px-6 py-14 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-red-50 text-red-700">
          <Ban aria-hidden="true" className="size-6" />
        </span>
        <h1 className="font-serif text-3xl text-brand-ink">
          Esta tienda fue suspendida
        </h1>
        <p className="text-muted-foreground">
          {suspended.name} no está disponible en este momento.
        </p>
        {suspended.reason ? (
          <p className="rounded-xl bg-brand-cream px-4 py-3 text-sm whitespace-pre-line text-brand-ink">
            <span className="font-semibold">Motivo: </span>
            {suspended.reason}
          </p>
        ) : null}
        <Link href="/products" className={buttonVariants()}>
          Ver otros productos
        </Link>
      </section>
    );
  }

  if (error) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {error}
      </p>
    );
  }

  if (!store) {
    return <p className="text-sm text-muted-foreground">Cargando…</p>;
  }

  return (
    <>
      <ViewTracker storeId={store.id} ownerUserId={store.ownerUserId} />
      <StoreProfile store={store} />
    </>
  );
}
