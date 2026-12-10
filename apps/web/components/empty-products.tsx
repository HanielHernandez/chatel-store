import { Package } from "lucide-react";
import type { ReactNode } from "react";

/** Shown where a store's products would be listed while there are none. */
export function EmptyProducts({
  description,
  action,
}: {
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-3xl border border-dashed border-brand-line bg-brand-cream px-6 py-10 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-white text-brand shadow-sm">
        <Package aria-hidden="true" className="size-5" />
      </span>
      <p className="font-medium text-brand-ink">No hay productos por ahora</p>
      <p className="max-w-sm text-sm text-muted-foreground">{description}</p>
      {action}
    </div>
  );
}
