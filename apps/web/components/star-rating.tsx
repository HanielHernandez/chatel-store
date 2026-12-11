import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

/** Five stars filled to `value` (0 to 5), with the average and count beside them. */
export function StarRating({
  value,
  count,
  className,
}: {
  value: number | null;
  count?: number;
  className?: string;
}) {
  const rounded = Math.round(value ?? 0);
  const label =
    value === null
      ? "Sin reseñas todavía"
      : `${value.toFixed(1)} de 5 estrellas${count === undefined ? "" : `, ${count} reseñas`}`;

  return (
    <span
      role="img"
      aria-label={label}
      className={cn("inline-flex items-center gap-1.5 text-sm", className)}
    >
      <span className="flex" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((star) => (
          <Star
            key={star}
            className={cn(
              "size-4",
              star <= rounded
                ? "fill-amber-400 text-amber-400"
                : "text-brand-line",
            )}
          />
        ))}
      </span>
      <span aria-hidden="true" className="text-muted-foreground tabular-nums">
        {value === null
          ? "Sin reseñas"
          : `${value.toFixed(1)}${count === undefined ? "" : ` (${count})`}`}
      </span>
    </span>
  );
}
