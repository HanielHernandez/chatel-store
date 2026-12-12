"use client";

import { Ban, CircleCheck, MoreVertical } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type StoreRecord, setStoreStatus } from "@/lib/catalog";
import { cn } from "@/lib/utils";

export type StoreStatusChange = {
  store: StoreRecord;
  status: "ACTIVE" | "SUSPENDED";
};

const activateLabel = (store: StoreRecord) =>
  store.status === "SUSPENDED" ? "Reactivar" : "Publicar";

/** A store row's menu: publish, reactivate or suspend. */
export function StoreStatusMenu({
  store,
  onPick,
}: {
  store: StoreRecord;
  onPick: (change: StoreStatusChange) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Opciones de ${store.name}`}
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon" }),
          "rounded-full",
        )}
      >
        <MoreVertical aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {store.status !== "ACTIVE" ? (
          <DropdownMenuItem onClick={() => onPick({ store, status: "ACTIVE" })}>
            <CircleCheck />
            {activateLabel(store)}
          </DropdownMenuItem>
        ) : null}
        {store.status !== "SUSPENDED" ? (
          <DropdownMenuItem
            variant="destructive"
            onClick={() => onPick({ store, status: "SUSPENDED" })}
          >
            <Ban />
            Suspender
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Confirms a status change. Suspending asks for the public reason. */
export function StoreStatusDialog({
  change,
  onClose,
  onSaved,
}: {
  change: StoreStatusChange | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const reasonId = useId();
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const suspending = change?.status === "SUSPENDED";

  useEffect(() => {
    if (change) {
      setReason("");
      setError(null);
    }
  }, [change]);

  async function save() {
    if (!change) {
      return;
    }
    if (suspending && !reason.trim()) {
      setError("Escribí el motivo de la suspensión.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      await setStoreStatus(
        change.store.id,
        change.status === "SUSPENDED"
          ? { status: "SUSPENDED", reason: reason.trim() }
          : { status: "ACTIVE" },
      );
      onSaved();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo cambiar el estado.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open={change !== null}
      onOpenChange={(open) => {
        if (!open && !pending) {
          onClose();
        }
      }}
    >
      <DialogContent>
        {change ? (
          <>
            <DialogHeader>
              <DialogTitle>
                {suspending
                  ? "¿Suspender esta tienda?"
                  : `¿${activateLabel(change.store)} esta tienda?`}
              </DialogTitle>
              <DialogDescription>
                {suspending
                  ? `${change.store.name} y sus productos dejan de verse, y no podrá recibir pedidos nuevos.`
                  : `${change.store.name} y sus productos activos se verán en Chatel.`}
              </DialogDescription>
            </DialogHeader>
            {suspending ? (
              <div className="space-y-1.5">
                <Label htmlFor={reasonId}>Motivo</Label>
                <Textarea
                  id={reasonId}
                  value={reason}
                  maxLength={500}
                  disabled={pending}
                  onChange={(event) => setReason(event.target.value)}
                  className="min-h-24 rounded-xl bg-brand-cream"
                />
                <p className="text-xs text-muted-foreground">
                  Lo verá cualquier persona que visite la página de la tienda.
                </p>
              </div>
            ) : null}
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <div className="mt-4 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                className="rounded-full"
                disabled={pending}
                onClick={onClose}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant={suspending ? "destructive" : "default"}
                className="rounded-full"
                disabled={pending}
                onClick={() => void save()}
              >
                {pending
                  ? "Guardando…"
                  : suspending
                    ? "Suspender"
                    : activateLabel(change.store)}
              </Button>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
