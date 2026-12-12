import { cn } from "@/lib/utils";

/**
 * "Agotado" over a product's image: the store tracks its stock and has none
 * left. Put it inside a `relative` container.
 */
export function SoldOutBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "absolute top-2 left-2 rounded-full bg-brand-ink/85 px-2.5 py-1 text-xs font-semibold text-white shadow-sm",
        className,
      )}
    >
      Agotado
    </span>
  );
}
