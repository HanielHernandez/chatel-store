"use client";

import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Order, OrderPricingInput } from "@/lib/orders";
import { formatProductPrice } from "@/lib/products";

type AdjustmentKind = "none" | "discount" | "extra";

/** Makes the chosen adjustment stand out on the cream dialog. */
const pressedClass =
  "flex-1 bg-white data-pressed:border-brand data-pressed:bg-brand data-pressed:text-white aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-white";

const toCents = (amount: number) => Math.round(amount * 100);

/** A typed amount as a number, or null when it isn't a valid one. */
function parseAmount(text: string): number | null {
  const clean = text.trim().replace(",", ".");
  if (clean === "") {
    return 0;
  }
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) {
    return null;
  }
  return Number(clean);
}

const amountText = (value: number) => (value === 0 ? "" : String(value));

type DialogProps = {
  order: Order | null;
  saving: boolean;
  error: string | null;
  onConfirm: (order: Order, pricing: OrderPricingInput) => void;
  onClose: () => void;
};

/**
 * Lets the store confirm the final total of a pending order before
 * accepting it: a delivery fee, and a discount or extra charge with a note
 * for the customer. `onConfirm` saves it and accepts the order.
 */
export function OrderPricingDialog(props: DialogProps) {
  const { order, saving, onClose } = props;
  return (
    <Dialog
      open={order !== null}
      onOpenChange={(open) => !open && !saving && onClose()}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Confirmar total y aceptar</DialogTitle>
          <DialogDescription>
            Agregá el envío o un ajuste si hace falta. El cliente ve el total
            final en su pedido.
          </DialogDescription>
        </DialogHeader>
        {/* Keyed so each order starts from its own saved values. */}
        {order ? <PricingForm key={order.id} {...props} order={order} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function PricingForm({
  order,
  saving,
  error,
  onConfirm,
  onClose,
}: DialogProps & { order: Order }) {
  const [fee, setFee] = useState(amountText(order.deliveryFee));
  const [kind, setKind] = useState<AdjustmentKind>(
    order.adjustment < 0 ? "discount" : order.adjustment > 0 ? "extra" : "none",
  );
  const [amount, setAmount] = useState(amountText(Math.abs(order.adjustment)));
  const [note, setNote] = useState(order.adjustmentNote ?? "");

  const feeValue = parseAmount(fee);
  const amountValue = kind === "none" ? 0 : parseAmount(amount);
  const adjustment =
    amountValue === null
      ? null
      : kind === "discount"
        ? -amountValue
        : amountValue;
  const totalCents =
    feeValue === null || adjustment === null
      ? null
      : toCents(order.subtotal) + toCents(feeValue) + toCents(adjustment);
  const noteMissing = adjustment !== null && adjustment !== 0 && !note.trim();
  const problem =
    feeValue === null || amountValue === null
      ? "Escribí montos válidos, con hasta dos decimales."
      : totalCents !== null && totalCents < 0
        ? "El descuento no puede ser mayor que el total."
        : null;
  const canSubmit = !saving && problem === null && !noteMissing;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit || feeValue === null || adjustment === null) {
      return;
    }
    onConfirm(order, {
      deliveryFee: feeValue,
      adjustment,
      ...(adjustment !== 0 ? { adjustmentNote: note.trim() } : {}),
    });
  }

  const currency = order.currency;

  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">Subtotal de productos</span>
        <span className="tabular-nums">
          {formatProductPrice(order.subtotal, currency)}
        </span>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="pricing-fee">
          Envío{order.fulfillment === "pickup" ? " (retira en tienda)" : ""}
        </Label>
        <Input
          id="pricing-fee"
          inputMode="decimal"
          placeholder="0.00"
          value={fee}
          onChange={(event) => setFee(event.target.value)}
          className="tabular-nums"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Ajuste</span>
        <ToggleGroup
          value={[kind]}
          onValueChange={(value: string[]) => {
            const next = value[0] as AdjustmentKind | undefined;
            if (next) setKind(next);
          }}
          variant="outline"
          className="w-full"
        >
          <ToggleGroupItem value="none" className={pressedClass}>
            Ninguno
          </ToggleGroupItem>
          <ToggleGroupItem value="discount" className={pressedClass}>
            Descuento
          </ToggleGroupItem>
          <ToggleGroupItem value="extra" className={pressedClass}>
            Cargo extra
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      {kind !== "none" ? (
        <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pricing-amount">Monto</Label>
            <Input
              id="pricing-amount"
              inputMode="decimal"
              placeholder="0.00"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className="tabular-nums"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pricing-note">Motivo (lo ve el cliente)</Label>
            <Input
              id="pricing-note"
              maxLength={200}
              placeholder={
                kind === "discount"
                  ? "Ej.: descuento de cliente frecuente"
                  : "Ej.: empaque para regalo"
              }
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
        </div>
      ) : null}

      <div className="flex items-baseline justify-between border-t border-dashed pt-3">
        <span className="font-semibold">Total final</span>
        <span className="text-xl font-semibold text-brand tabular-nums">
          {totalCents === null || totalCents < 0
            ? "—"
            : formatProductPrice(totalCents / 100, currency)}
        </span>
      </div>

      {problem || error ? (
        <p role="alert" className="text-sm text-destructive">
          {problem ?? error}
        </p>
      ) : null}

      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          className="rounded-full"
          disabled={saving}
          onClick={onClose}
        >
          Cancelar
        </Button>
        <Button type="submit" className="rounded-full" disabled={!canSubmit}>
          {saving ? "Aceptando…" : "Aceptar pedido"}
        </Button>
      </div>
    </form>
  );
}
