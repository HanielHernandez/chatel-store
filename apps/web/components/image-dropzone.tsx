"use client";

import { ImagePlus } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { type StoreImageKind, uploadStoreImage } from "@/lib/uploads";
import { cn } from "@/lib/utils";

const maxBytes = 5 * 1024 * 1024;
const accepted = "image/jpeg,image/png,image/webp";

export function ImageDropzone({
  label,
  kind,
  value,
  onChange,
  onPendingChange,
  disabled,
}: {
  label: string;
  kind: StoreImageKind;
  value: string | null;
  onChange: (url: string | null) => void;
  onPendingChange?: (pending: boolean) => void;
  disabled?: boolean;
}) {
  const inputId = useId();
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File | undefined) {
    if (!file || disabled || uploading) {
      return;
    }

    if (file.size <= 0 || file.size > maxBytes) {
      setError("La imagen puede pesar hasta 5 MB.");
      return;
    }

    setError(null);
    setUploading(true);
    onPendingChange?.(true);

    try {
      const uploaded = await uploadStoreImage(kind, file);
      onChange(uploaded.url);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo guardar la imagen.",
      );
    } finally {
      setUploading(false);
      onPendingChange?.(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium text-brand-ink">{label}</p>
      <label
        htmlFor={inputId}
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled && !uploading) {
            setDragging(true);
          }
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void upload(event.dataTransfer.files[0]);
        }}
        className={cn(
          "flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-brand-line bg-brand-cream px-4 py-4 text-center text-sm text-brand-ink",
          dragging && "border-brand bg-white",
          (disabled || uploading) && "pointer-events-none opacity-60",
        )}
      >
        <input
          id={inputId}
          type="file"
          accept={accepted}
          className="sr-only"
          disabled={disabled || uploading}
          onChange={(event) => {
            void upload(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        {value ? (
          // biome-ignore lint/performance/noImgElement: preview uses the uploaded object URL host
          <img
            src={value}
            alt=""
            className="max-h-28 max-w-full rounded-lg object-contain"
          />
        ) : (
          <>
            <ImagePlus className="size-5 text-brand" />
            <span>
              {uploading
                ? "Subiendo…"
                : "Arrastrá una imagen o hacé clic para elegirla"}
            </span>
            <span className="text-xs text-muted-foreground">
              JPG, PNG o WebP. Hasta 5 MB.
            </span>
          </>
        )}
      </label>
      {value ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled || uploading}
          onClick={() => onChange(null)}
        >
          Quitar
        </Button>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
