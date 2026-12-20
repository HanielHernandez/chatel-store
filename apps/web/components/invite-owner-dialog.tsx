"use client";

import { type FormEvent, useEffect, useState } from "react";
import { FilterSelect } from "@/components/dashboard/filters";
import { InviteLinkField } from "@/components/invite-link";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { inviteOwner, type SentOwnerInvite } from "@/lib/owner-invites";
import { formatMoney, listPlans, type Plan } from "@/lib/plans";
import { cn } from "@/lib/utils";

function planLabel(plan: Plan): string {
  const price =
    plan.discountPrice !== null
      ? `${formatMoney(plan.discountPrice, plan.currency)}/mes (precio de lanzamiento, normal ${formatMoney(plan.price, plan.currency)})`
      : `${formatMoney(plan.price, plan.currency)}/mes`;
  return `${plan.name} · ${price}`;
}

/**
 * Invites a store owner by email. Plans are paid by bank transfer for now,
 * so the admin picks the plan paid for and writes the receipt number.
 */
export function InviteOwnerDialog({
  onInvited,
}: {
  /** Called after an invitation is sent, to refresh a list. */
  onInvited?: () => void;
} = {}) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [planId, setPlanId] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<SentOwnerInvite | null>(null);

  useEffect(() => {
    if (!open || plans) {
      return;
    }
    listPlans()
      .then((items) => {
        setPlans(items);
        setPlanId((current) => current || (items[0]?.id ?? ""));
      })
      .catch(() => setError("No se pudieron cargar los planes."));
  }, [open, plans]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!planId) {
      setError("Elegí un plan.");
      return;
    }
    setError(null);
    setPending(true);

    try {
      const result = await inviteOwner({
        email: email.trim(),
        planId,
        paymentReference: paymentReference.trim(),
      });
      setSent(result);
      setEmail("");
      setPaymentReference("");
      onInvited?.();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo enviar la invitación.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setError(null);
          setSent(null);
        }
      }}
    >
      <DialogTrigger className={cn(buttonVariants(), "h-12 rounded-full px-6")}>
        Invitar dueño
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invitar dueño</DialogTitle>
          <DialogDescription>
            Enviamos un enlace para crear la cuenta y la tienda. Vence en 24
            horas. Elegí el plan que pagó por transferencia y anotá el
            comprobante.
          </DialogDescription>
        </DialogHeader>
        {sent ? (
          <div className="mt-6 space-y-4">
            <p className="text-sm text-brand-ink">
              Enviamos la invitación a {sent.email}. También podés copiar el
              enlace y mandárselo por otro medio.
            </p>
            <InviteLinkField link={sent.link} expiresAt={sent.expiresAt} />
          </div>
        ) : (
          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="invite-email">Correo</Label>
              <Input
                id="invite-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="h-12 rounded-xl bg-brand-cream"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invite-plan">Plan</Label>
              {plans && plans.length > 0 ? (
                <FilterSelect
                  label="Plan"
                  value={planId}
                  options={plans.map((plan) => ({
                    value: plan.id,
                    label: planLabel(plan),
                  }))}
                  onChange={setPlanId}
                  className="h-12 rounded-xl bg-brand-cream sm:w-full"
                />
              ) : (
                <p id="invite-plan" className="text-sm text-muted-foreground">
                  {plans ? "No hay planes disponibles." : "Cargando planes…"}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invite-receipt">ID del comprobante de pago</Label>
              <Input
                id="invite-receipt"
                required
                maxLength={100}
                placeholder="Ej.: número de la transferencia"
                value={paymentReference}
                onChange={(event) => setPaymentReference(event.target.value)}
                className="h-12 rounded-xl bg-brand-cream"
              />
            </div>
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <Button
              type="submit"
              disabled={pending || !planId}
              className="h-12 rounded-full px-6"
            >
              {pending ? "Enviando…" : "Invitar"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
