"use client";

import { CheckIcon, CopyIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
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

const expiryFormat = new Intl.DateTimeFormat("es-NI", {
  dateStyle: "medium",
  timeStyle: "short",
});

async function copyText(text: string, field: HTMLInputElement | null) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Without clipboard permission: select it so it can be copied by hand.
    field?.select();
    return document.execCommand?.("copy") ?? false;
  }
}

/**
 * An invitation's onboarding link in a read-only field, with a copy button,
 * so an admin can also share it by WhatsApp or another channel.
 */
export function InviteLinkField({
  link,
  expiresAt,
}: {
  link: string;
  expiresAt: string;
}) {
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <div className="space-y-1.5">
      <Label htmlFor="invite-link">Enlace de invitación</Label>
      <div className="flex gap-2">
        <Input
          id="invite-link"
          ref={field}
          readOnly
          value={link}
          onFocus={(event) => event.currentTarget.select()}
          className="h-12 min-w-0 flex-1 rounded-xl bg-brand-cream font-mono text-xs"
        />
        <Button
          type="button"
          onClick={async () => setCopied(await copyText(link, field.current))}
          className="h-12 shrink-0 rounded-full px-5"
        >
          {copied ? <CheckIcon /> : <CopyIcon />}
          {copied ? "Copiado" : "Copiar"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {copied
          ? "Enlace copiado. Pegalo en WhatsApp o donde lo necesités."
          : `Vence: ${expiryFormat.format(new Date(expiresAt))}`}
      </p>
    </div>
  );
}

/** A modal with an invitation's link to copy. */
export function InviteLinkDialog({
  invite,
  message,
  onClose,
}: {
  /** Open while set. */
  invite: { email: string; link: string; expiresAt: string } | null;
  /** Shown above the link, such as "Reenviamos la invitación". */
  message?: string;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={invite !== null}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Enlace de invitación</DialogTitle>
          <DialogDescription>
            {message ??
              `Compartí este enlace con ${invite?.email ?? "el dueño"} para que cree su cuenta y su tienda.`}
          </DialogDescription>
        </DialogHeader>
        {invite ? (
          <div className="mt-6">
            <InviteLinkField link={invite.link} expiresAt={invite.expiresAt} />
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
