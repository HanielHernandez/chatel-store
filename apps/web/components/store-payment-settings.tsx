"use client";

import { Banknote, Bike, Landmark } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type StoreRecord, updateStore } from "@/lib/catalog";

const nicaraguanBanks = [
  "BAC Credomatic",
  "Banpro",
  "Lafise Bancentro",
  "BDF",
  "Ficohsa",
  "Avanz",
  "Atlántida",
];

const maxBanks = 12;

const checkRow = "flex items-center gap-2 text-sm";

/** How the store gets paid, its banks, and what it charges for delivery. */
export function StorePaymentSettings({
  store,
  onUpdated,
}: {
  store: StoreRecord;
  onUpdated: (store: StoreRecord) => void;
}) {
  const [cash, setCash] = useState(store.acceptsCash);
  const [transfer, setTransfer] = useState(store.acceptsTransfer);
  const [banks, setBanks] = useState(store.transferBanks);
  const [otherBank, setOtherBank] = useState("");
  const [fee, setFee] = useState(String(store.deliveryFee));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const id = `payment-${store.id}`;
  const currencySign = store.currency === "USD" ? "US$" : "C$";
  const choices = [...new Set([...nicaraguanBanks, ...banks])];

  function toggleBank(bank: string, checked: boolean) {
    setBanks((current) =>
      checked ? [...current, bank] : current.filter((item) => item !== bank),
    );
  }

  function addOtherBank() {
    const bank = otherBank.trim();
    if (bank && !banks.includes(bank)) {
      setBanks([...banks, bank]);
    }
    setOtherBank("");
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaved(false);
    const deliveryFee = Number(fee.trim() || "0");
    if (!cash && !transfer) {
      setError("Elegí al menos un método de pago.");
      return;
    }
    if (transfer && banks.length === 0) {
      setError("Elegí al menos un banco para las transferencias.");
      return;
    }
    if (!Number.isFinite(deliveryFee) || deliveryFee < 0) {
      setError("Escribí un costo de envío válido.");
      return;
    }
    if (banks.length > maxBanks) {
      setError(`Podés elegir hasta ${maxBanks} bancos.`);
      return;
    }

    setPending(true);
    setError(null);
    try {
      onUpdated(
        await updateStore(store.id, {
          acceptsCash: cash,
          acceptsTransfer: transfer,
          transferBanks: banks,
          deliveryFee: Math.round(deliveryFee * 100) / 100,
        }),
      );
      setSaved(true);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "No se pudo guardar.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={save}
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-5 rounded-3xl border border-brand-line bg-white p-6"
    >
      <h2 id={`${id}-title`} className="font-serif text-2xl text-brand-ink">
        Pagos y envío
      </h2>

      <fieldset className="flex flex-col gap-3" disabled={pending}>
        <legend className="mb-2 text-sm font-semibold">
          Métodos soportados
        </legend>
        <label className={checkRow}>
          <input
            type="checkbox"
            checked={transfer}
            onChange={(event) => setTransfer(event.target.checked)}
          />
          <Landmark aria-hidden="true" className="size-4 text-brand" />
          Transferencia
        </label>
        {transfer ? (
          <div className="ml-6 flex flex-col gap-3 rounded-2xl bg-brand-cream/60 p-4">
            <p className="text-sm text-muted-foreground">
              ¿Qué bancos soportás?
            </p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {choices.map((bank) => (
                <label key={bank} className={checkRow}>
                  <input
                    type="checkbox"
                    checked={banks.includes(bank)}
                    onChange={(event) => toggleBank(bank, event.target.checked)}
                  />
                  {bank}
                </label>
              ))}
            </div>
            <div className="flex max-w-sm gap-2">
              <Input
                aria-label="Otro banco"
                placeholder="Otro banco"
                value={otherBank}
                maxLength={60}
                className="h-10 rounded-xl bg-white"
                onChange={(event) => setOtherBank(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addOtherBank();
                  }
                }}
              />
              <Button
                type="button"
                variant="outline"
                className="h-10"
                onClick={addOtherBank}
              >
                Añadir
              </Button>
            </div>
          </div>
        ) : null}
        <label className={checkRow}>
          <input
            type="checkbox"
            checked={cash}
            onChange={(event) => setCash(event.target.checked)}
          />
          <Banknote aria-hidden="true" className="size-4 text-brand" />
          Efectivo
        </label>
      </fieldset>

      <div className="flex max-w-xs flex-col gap-1.5">
        <Label htmlFor={`${id}-fee`}>
          <Bike aria-hidden="true" className="size-4 text-brand" />
          Costo fijo de delivery ({currencySign})
        </Label>
        <Input
          id={`${id}-fee`}
          type="number"
          inputMode="decimal"
          min={0}
          max={99999}
          step="0.01"
          value={fee}
          disabled={pending}
          className="h-11 rounded-xl bg-brand-cream"
          onChange={(event) => setFee(event.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          Se suma a cada pedido con entrega a domicilio. Dejalo en 0 si lo
          calculás en cada pedido.
        </p>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p role="status" className="text-sm text-brand">
          Cambios guardados.
        </p>
      ) : null}
      <Button type="submit" disabled={pending} className="h-11 w-fit px-6">
        {pending ? "Guardando…" : "Guardar"}
      </Button>
    </form>
  );
}
