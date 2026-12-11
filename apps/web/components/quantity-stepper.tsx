"use client";

import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { maxCartQuantity } from "@/lib/cart";
import { cn } from "@/lib/utils";

/** − 2 + : the number can also be typed; it stays between 1 and 99. */
export function QuantityStepper({
  value,
  onChange,
  label = "Cantidad",
  className,
}: {
  value: number;
  onChange: (value: number) => void;
  /** Names the field for screen readers, e.g. with the product's name. */
  label?: string;
  className?: string;
}) {
  const set = (next: number) =>
    onChange(Math.min(maxCartQuantity, Math.max(1, Math.trunc(next) || 1)));
  return (
    <fieldset
      className={cn(
        "flex h-12 w-fit min-w-0 shrink-0 items-center rounded-full border border-brand-line bg-white",
        className,
      )}
    >
      <legend className="sr-only">{label}</legend>
      <Button
        type="button"
        variant="ghost"
        size="icon-lg"
        aria-label="Quitar uno"
        disabled={value <= 1}
        className="size-11 rounded-full"
        onClick={() => set(value - 1)}
      >
        <Minus aria-hidden />
      </Button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label={label}
        value={value}
        onChange={(event) => set(Number(event.target.value.replace(/\D/g, "")))}
        onFocus={(event) => event.target.select()}
        className="w-9 bg-transparent text-center text-base font-semibold text-brand-ink tabular-nums outline-none focus-visible:underline"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon-lg"
        aria-label="Agregar uno"
        disabled={value >= maxCartQuantity}
        className="size-11 rounded-full"
        onClick={() => set(value + 1)}
      >
        <Plus aria-hidden />
      </Button>
    </fieldset>
  );
}
