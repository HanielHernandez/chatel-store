"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ProductForm } from "@/components/product-form";
import { buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { listMyStores, type StoreRecord } from "@/lib/catalog";
import { getProduct, type ProductDetail } from "@/lib/products";
import { cn } from "@/lib/utils";

function BackToProducts() {
  return (
    <Link
      href="/dashboard/products"
      className={cn(
        buttonVariants({ variant: "outline" }),
        "h-10 rounded-full bg-white px-5",
      )}
    >
      Volver a productos
    </Link>
  );
}

/** Creates a product in one of the owner's stores. */
export function NewProductView() {
  const [stores, setStores] = useState<StoreRecord[] | null>(null);
  const [storeId, setStoreId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    listMyStores()
      .then((items) => {
        if (active) {
          setStores(items);
          setStoreId(items[0]?.id ?? null);
        }
      })
      .catch(() => {
        if (active) {
          setError("No se pudo cargar tu tienda.");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {error}
      </p>
    );
  }
  if (!stores) {
    return <p className="text-sm text-muted-foreground">Cargando…</p>;
  }
  if (!storeId) {
    return (
      <div className="space-y-3">
        <p className="text-muted-foreground">
          Primero necesitás una tienda para agregar productos.
        </p>
        <Link
          href="/dashboard/store"
          className={cn(buttonVariants(), "h-10 rounded-full px-5")}
        >
          Ir a mi tienda
        </Link>
      </div>
    );
  }

  return (
    <ProductForm
      mode="create"
      storeId={storeId}
      storePicker={
        stores.length > 1 ? (
          <div className="max-w-sm space-y-1.5">
            <Label htmlFor="product-store">Tienda</Label>
            <Select
              value={storeId}
              onValueChange={(value) => {
                if (value) {
                  setStoreId(value);
                }
              }}
            >
              <SelectTrigger
                id="product-store"
                className="h-11 w-full rounded-xl bg-white"
              >
                <SelectValue>
                  {(value: string | null) =>
                    stores.find((store) => store.id === value)?.name ??
                    "Elegí una tienda"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {stores.map((store) => (
                  <SelectItem key={store.id} value={store.id}>
                    {store.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null
      }
    />
  );
}

/** Loads a product and edits it. */
export function EditProductView({ productId }: { productId: string }) {
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let active = true;
    getProduct(productId)
      .then((loaded) => {
        if (active) {
          setProduct(loaded);
        }
      })
      .catch(() => {
        if (active) {
          setMissing(true);
        }
      });
    return () => {
      active = false;
    };
  }, [productId]);

  if (missing) {
    return (
      <div className="space-y-3">
        <p className="text-muted-foreground">
          No encontramos este producto. Puede que se haya eliminado.
        </p>
        <BackToProducts />
      </div>
    );
  }
  if (!product) {
    return <p className="text-sm text-muted-foreground">Cargando…</p>;
  }
  return <ProductForm key={product.id} mode="edit" product={product} />;
}
