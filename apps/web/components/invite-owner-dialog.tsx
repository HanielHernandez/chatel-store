"use client";

import { type FormEvent, useState } from "react";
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
import { inviteOwner } from "@/lib/owner-invites";
import { cn } from "@/lib/utils";

export function InviteOwnerDialog() {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);

    try {
      const result = await inviteOwner(email.trim());
      setSentTo(result.email);
      setEmail("");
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
          setSentTo(null);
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
            horas.
          </DialogDescription>
        </DialogHeader>
        {sentTo ? (
          <p className="mt-6 text-sm text-brand-ink">
            Enviamos la invitación a {sentTo}.
          </p>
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
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <Button
              type="submit"
              disabled={pending}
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
