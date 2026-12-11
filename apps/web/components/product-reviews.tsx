"use client";

import { ChevronLeft, ChevronRight, Star } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { StarRating } from "@/components/star-rating";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ApiRequestError } from "@/lib/api";
import { avatarUrl } from "@/lib/avatar";
import {
  getReviewEligibility,
  listReviews,
  type ReviewEligibility,
  type ReviewPage,
  type ReviewSort,
  reviewPageSize,
  saveReview,
} from "@/lib/reviews";
import { useSessionStore } from "@/lib/session";
import { cn } from "@/lib/utils";

const sorts: { value: ReviewSort; label: string }[] = [
  { value: "recent", label: "Más recientes" },
  { value: "highest", label: "Más positivas" },
  { value: "lowest", label: "Más negativas" },
];

const dateFormat = new Intl.DateTimeFormat("es-NI", { dateStyle: "medium" });

function messageFrom(caught: unknown, fallback: string) {
  return caught instanceof Error ? caught.message : fallback;
}

function Summary({ page }: { page: ReviewPage }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-8">
      <div className="flex flex-col items-start gap-1">
        <p className="font-serif text-5xl text-brand-ink tabular-nums">
          {page.avgRating === null ? "–" : page.avgRating.toFixed(1)}
        </p>
        <StarRating value={page.avgRating} />
        <p className="text-sm text-muted-foreground">
          {page.total === 1 ? "1 reseña" : `${page.total} reseñas`}
        </p>
      </div>
      <ul className="flex min-w-0 flex-1 flex-col gap-1.5">
        {[5, 4, 3, 2, 1].map((star) => {
          const total = page.distribution[String(star)] ?? 0;
          const share = page.total > 0 ? (total / page.total) * 100 : 0;
          return (
            <li key={star} className="flex items-center gap-2 text-xs">
              <span className="w-8 shrink-0 tabular-nums">{star} ★</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-brand-cream">
                <span
                  className="block h-full rounded-full bg-amber-400"
                  style={{ width: `${share}%` }}
                />
              </span>
              <span className="w-6 shrink-0 text-right text-muted-foreground tabular-nums">
                {total}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function StarPicker({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (value: number) => void;
  disabled: boolean;
}) {
  return (
    <fieldset className="flex gap-1" disabled={disabled}>
      <legend className="sr-only">Calificación</legend>
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          aria-label={`${star} ${star === 1 ? "estrella" : "estrellas"}`}
          aria-pressed={star <= value}
          onClick={() => onChange(star)}
          className="rounded-md p-1 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <Star
            aria-hidden="true"
            className={cn(
              "size-7",
              star <= value
                ? "fill-amber-400 text-amber-400"
                : "text-brand-line",
            )}
          />
        </button>
      ))}
    </fieldset>
  );
}

/** The write-a-review area: a form, or the reason the visitor cannot write one. */
function ReviewForm({
  productId,
  onSaved,
}: {
  productId: string;
  onSaved: () => void;
}) {
  const user = useSessionStore((state) => state.user);
  const status = useSessionStore((state) => state.status);
  const loadSession = useSessionStore((state) => state.loadSession);
  const [eligibility, setEligibility] = useState<ReviewEligibility | null>(
    null,
  );
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (useSessionStore.getState().status === "unknown") {
      void loadSession();
    }
  }, [loadSession]);

  const userId = user?.id ?? null;
  useEffect(() => {
    if (!userId) {
      setEligibility(null);
      return;
    }
    let active = true;
    getReviewEligibility(productId)
      .then((result) => {
        if (!active) {
          return;
        }
        setEligibility(result);
        if (result.review) {
          setRating(result.review.rating);
          setComment(result.review.comment ?? "");
        }
      })
      .catch((caught) => {
        if (active) {
          setError(messageFrom(caught, "No se pudo cargar tu reseña."));
        }
      });
    return () => {
      active = false;
    };
  }, [productId, userId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rating < 1) {
      setError("Elegí cuántas estrellas le das.");
      return;
    }
    setPending(true);
    setError(null);
    setSaved(false);
    try {
      const review = await saveReview(productId, {
        rating,
        comment: comment.trim() || null,
      });
      setEligibility({ canReview: true, reason: null, review });
      setSaved(true);
      onSaved();
    } catch (caught) {
      if (
        caught instanceof ApiRequestError &&
        caught.code === "ORDER_REQUIRED"
      ) {
        setEligibility({
          canReview: false,
          reason: "ORDER_REQUIRED",
          review: null,
        });
      } else {
        setError(messageFrom(caught, "No se pudo guardar tu reseña."));
      }
    } finally {
      setPending(false);
    }
  }

  const box = "rounded-2xl bg-brand-cream/60 p-4 text-sm text-brand-ink";

  if (status === "unknown") {
    return <Skeleton className="h-16 w-full rounded-2xl" />;
  }

  if (!user) {
    return (
      <div className={cn(box, "flex flex-col gap-3")}>
        <p>Ingresá a tu cuenta para dejar una reseña.</p>
        <Link
          href={`/login?callbackURL=${encodeURIComponent(`/products/${productId}`)}`}
          className={buttonVariants({
            className: "w-fit rounded-full px-5",
          })}
        >
          Ingresar
        </Link>
      </div>
    );
  }

  if (!eligibility) {
    return error ? (
      <p role="alert" className="text-sm text-destructive">
        {error}
      </p>
    ) : (
      <Skeleton className="h-16 w-full rounded-2xl" />
    );
  }

  if (!eligibility.canReview) {
    return (
      <p role="status" className={box}>
        Primero tenés que pedir este producto para poder reseñarlo. Podés opinar
        cuando la tienda complete tu pedido.
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <h3 className="font-semibold text-brand-ink">
        {eligibility.review ? "Editá tu reseña" : "Dejá tu reseña"}
      </h3>
      <StarPicker value={rating} onChange={setRating} disabled={pending} />
      <Textarea
        aria-label="Comentario"
        value={comment}
        maxLength={2000}
        disabled={pending}
        placeholder="Contá cómo fue tu experiencia (opcional)"
        className="min-h-24 rounded-xl bg-brand-cream"
        onChange={(event) => setComment(event.target.value)}
      />
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p role="status" className="text-sm text-brand-ink">
          Guardamos tu reseña. ¡Gracias!
        </p>
      ) : null}
      <Button
        type="submit"
        disabled={pending}
        className="h-11 w-fit rounded-full px-6"
      >
        {pending
          ? "Guardando…"
          : eligibility.review
            ? "Actualizar"
            : "Publicar"}
      </Button>
    </form>
  );
}

function ReviewItem({ review }: { review: ReviewPage["items"][number] }) {
  return (
    <li className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
      <div className="flex items-center gap-3">
        {review.author.image ? (
          // biome-ignore lint/performance/noImgElement: the avatar is an external URL
          <img
            src={review.author.image}
            alt=""
            className="size-9 rounded-full object-cover"
          />
        ) : (
          <Image
            src={avatarUrl(review.author.name)}
            alt=""
            width={36}
            height={36}
            className="size-9 rounded-full"
          />
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-brand-ink">
            {review.author.name}
          </p>
          <p className="text-xs text-muted-foreground">
            {dateFormat.format(new Date(review.createdAt))}
          </p>
        </div>
      </div>
      <StarRating value={review.rating} />
      {review.comment ? (
        <p className="text-sm leading-relaxed whitespace-pre-line text-brand-ink/85">
          {review.comment}
        </p>
      ) : null}
    </li>
  );
}

/** A product's reviews: summary, sort, paginated list, and the review form. */
export function ProductReviews({ productId }: { productId: string }) {
  const [sort, setSort] = useState<ReviewSort>("recent");
  const [pageNumber, setPageNumber] = useState(1);
  const [data, setData] = useState<ReviewPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    // `reload` re-runs this after a review is saved.
    void reload;
    listReviews(productId, { page: pageNumber, sort })
      .then((result) => {
        if (active) {
          setData(result);
          setError(null);
        }
      })
      .catch((caught) => {
        if (active) {
          setError(messageFrom(caught, "No se pudieron cargar las reseñas."));
        }
      });
    return () => {
      active = false;
    };
  }, [productId, pageNumber, sort, reload]);

  const refresh = useCallback(() => {
    setPageNumber(1);
    setSort("recent");
    setReload((value) => value + 1);
  }, []);

  const pages = data ? Math.max(1, Math.ceil(data.total / reviewPageSize)) : 1;

  return (
    <section
      aria-labelledby="reviews-title"
      className="flex flex-col gap-5 rounded-3xl border border-brand-line bg-white p-5 sm:p-6"
    >
      <h2 id="reviews-title" className="font-serif text-2xl text-brand-ink">
        Reseñas
      </h2>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {data === null && !error ? <Skeleton className="h-28 w-full" /> : null}

      {data ? <Summary page={data} /> : null}

      <ReviewForm productId={productId} onSaved={refresh} />

      {data && data.total > 0 ? (
        <>
          <div className="flex items-center justify-between gap-3 border-t border-brand-line pt-4">
            <p className="text-sm text-muted-foreground">Ordenar por</p>
            <Select
              value={sort}
              onValueChange={(value) => {
                if (value) {
                  setSort(value as ReviewSort);
                  setPageNumber(1);
                }
              }}
            >
              <SelectTrigger aria-label="Ordenar reseñas" className="w-48">
                <SelectValue>
                  {sorts.find((item) => item.value === sort)?.label}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {sorts.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <ul className="flex flex-col divide-y divide-brand-line">
            {data.items.map((review) => (
              <ReviewItem key={review.id} review={review} />
            ))}
          </ul>
          {pages > 1 ? (
            <nav
              aria-label="Páginas de reseñas"
              className="flex items-center justify-between gap-3"
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pageNumber <= 1}
                onClick={() => setPageNumber((value) => value - 1)}
              >
                <ChevronLeft aria-hidden data-icon="inline-start" />
                Anterior
              </Button>
              <span className="text-sm text-muted-foreground tabular-nums">
                Página {pageNumber} de {pages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pageNumber >= pages}
                onClick={() => setPageNumber((value) => value + 1)}
              >
                Siguiente
                <ChevronRight aria-hidden data-icon="inline-end" />
              </Button>
            </nav>
          ) : null}
        </>
      ) : data ? (
        <p className="text-sm text-muted-foreground">
          Este producto todavía no tiene reseñas.
        </p>
      ) : null}
    </section>
  );
}
