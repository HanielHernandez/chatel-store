import { LoaderCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { type ImportJobStatus, isPending, statusLabels } from "@/lib/imports";
import { cn } from "@/lib/utils";

const tone: Record<ImportJobStatus, string> = {
  uploading: "bg-brand-cream text-brand-ink border-brand-line",
  uploaded: "bg-sky-50 text-sky-800 border-sky-200",
  queued: "bg-brand-cream text-brand-ink border-brand-line",
  processing: "bg-brand-cream text-brand-ink border-brand-line",
  review: "bg-brand-peach/30 text-brand-ink border-brand-peach",
  completed: "bg-emerald-50 text-emerald-800 border-emerald-200",
  failed: "bg-destructive/10 text-destructive border-destructive/20",
};

export function ImportStatusBadge({
  status,
  className,
}: {
  status: ImportJobStatus;
  className?: string;
}) {
  return (
    <Badge variant="outline" className={cn(tone[status], className)}>
      {isPending(status) || status === "uploading" ? (
        <LoaderCircle aria-hidden="true" className="animate-spin" />
      ) : null}
      {statusLabels[status]}
    </Badge>
  );
}
