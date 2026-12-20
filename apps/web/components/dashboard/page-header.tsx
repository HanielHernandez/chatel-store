import type { ReactNode } from "react";

/** The title block every dashboard view starts with. */
export function PageHeader({
  title,
  description,
  actions,
  meter,
  tourId,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** A small status shown at the top right, above the actions. */
  meter?: ReactNode;
  /** Lets the owner walkthrough point at this header. */
  tourId?: string;
}) {
  return (
    <div
      data-tour={tourId}
      className="flex flex-wrap items-end justify-between gap-3"
    >
      <div className="space-y-2">
        <h1 className="font-serif text-4xl">{title}</h1>
        {description ? (
          <p className="max-w-2xl text-sm text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {actions || meter ? (
        <div className="flex flex-col items-start gap-3 sm:items-end">
          {meter}
          {actions ? (
            <div className="flex flex-wrap gap-2">{actions}</div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
