"use client";

import { Star } from "lucide-react";
import Image from "next/image";
import { type FormEvent, useEffect, useState } from "react";
import { StarPicker } from "@/components/product-reviews";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { avatarUrl } from "@/lib/avatar";
import {
  type OrderStatus,
  orderStatusClass,
  orderStatusDescriptions,
  orderStatusLabels,
} from "@/lib/orders";
import {
  getReviewEligibility,
  type ReviewEligibility,
  saveReview,
} from "@/lib/reviews";
import { cn } from "@/lib/utils";

/** The status as a badge; hovering or focusing it explains what it means. */
export function OrderStatusBadge({
  status,
  className,
}: {
  status: OrderStatus;
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            // biome-ignore lint/a11y/noNoninteractiveTabindex: focusable so keyboard users can read the tooltip
            tabIndex={0}
            className={cn(
              "inline-flex h-6 cursor-help items-center rounded-full px-2.5 text-xs font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              orderStatusClass[status],
              className,
            )}
          />
        }
      >
        {orderStatusLabels[status]}
      </TooltipTrigger>
      <TooltipContent side="bottom">
        {orderStatusDescriptions[status]}
      </TooltipContent>
    </Tooltip>
  );
}

/** A store's logo, or a generated avatar from its name. */
export function StoreLogo({
  name,
  logoUrl,
  className,
}: {
  name: string;
  logoUrl: string | null;
  className?: string;
}) {
  const size = cn("size-11 shrink-0 rounded-full", className);
  return logoUrl ? (
    // biome-ignore lint/performance/noImgElement: the logo is an external upload URL
    <img
      src={logoUrl}
      alt=""
      className={cn(size, "border border-brand-line object-cover")}
    />
  ) : (
    <Image
      src={avatarUrl(name)}
      alt=""
      width={44}
      height={44}
      className={size}
    />
  );
}

/** A product's picture in an order line, or a neutral tile when it has none. */
export function LineImage({
  src,
  className,
}: {
  src: string | null;
  className?: string;
}) {
  const size = cn(
    "size-14 shrink-0 rounded-xl border border-brand-line",
    className,
  );
  return src ? (
    // biome-ignore lint/performance/noImgElement: product images are external upload URLs
    <img src={src} alt="" className={cn(size, "object-cover")} />
  ) : (
    <span aria-hidden="true" className={cn(size, "bg-brand-cream")} />
  );
}

/** "Reseñar" button that opens a dialog to rate a product from a completed order. */
export function ReviewProductButton({
  productId,
  productName,
}: {
  productId: string;
  productName: string;
}) {
  const [open, setOpen] = useState(false);
  const [eligibility, setEligibility] = useState<ReviewEligibility | null>(
    null,
  );
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    let active = true;
    setError(null);
    setSaved(false);
    getReviewEligibility(productId)
      .then((result) => {
        if (!active) {
          return;
        }
        setEligibility(result);
        setRating(result.review?.rating ?? 0);
        setComment(result.review?.comment ?? "");
      })
      .catch((caught) => {
        if (active) {
          setError(
            caught instanceof Error
              ? caught.message
              : "No se pudo cargar tu reseña.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [open, productId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rating < 1) {
      setError("Elegí cuántas estrellas le das.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const review = await saveReview(productId, {
        rating,
        comment: comment.trim() || null,
      });
      setEligibility({ canReview: true, reason: null, review });
      setSaved(true);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo guardar tu reseña.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-8 rounded-full px-3"
        onClick={() => setOpen(true)}
      >
        <Star aria-hidden data-icon="inline-start" />
        Reseñar
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reseñar producto</DialogTitle>
            <DialogDescription>{productName}</DialogDescription>
          </DialogHeader>
          {!eligibility && !error ? (
            <Skeleton className="h-32 w-full rounded-2xl" />
          ) : null}
          {eligibility && !eligibility.canReview ? (
            <p role="status" className="text-sm text-muted-foreground">
              Podés reseñar este producto cuando la tienda complete tu pedido.
            </p>
          ) : null}
          {eligibility?.canReview ? (
            <form onSubmit={submit} className="flex flex-col gap-3">
              <StarPicker
                value={rating}
                onChange={setRating}
                disabled={pending}
              />
              <Textarea
                aria-label="Comentario"
                value={comment}
                maxLength={2000}
                disabled={pending}
                placeholder="Contá cómo fue tu experiencia (opcional)"
                className="min-h-24 rounded-xl bg-brand-cream"
                onChange={(event) => setComment(event.target.value)}
              />
              {saved ? (
                <p role="status" className="text-sm text-brand-ink">
                  Guardamos tu reseña. ¡Gracias!
                </p>
              ) : null}
              <Button
                type="submit"
                disabled={pending}
                className="h-10 w-fit rounded-full px-6"
              >
                {pending
                  ? "Guardando…"
                  : eligibility.review
                    ? "Actualizar reseña"
                    : "Publicar reseña"}
              </Button>
            </form>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
