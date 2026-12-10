"use client";

import { useEffect, useState } from "react";
import { StoreProfile } from "@/components/store-profile";
import { getStoreBySlug, type StoreRecord } from "@/lib/catalog";

export function PublicStore({ slug }: { slug: string }) {
  const [store, setStore] = useState<StoreRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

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
        if (active) {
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

  return <StoreProfile store={store} />;
}
