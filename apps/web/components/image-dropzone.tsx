"use client";

import { ImagePlus } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { type StoreImageKind, uploadStoreImage } from "@/lib/uploads";
import { cn } from "@/lib/utils";

const maxBytes = 5 * 1024 * 1024;
const accepted = "image/jpeg,image/png,image/webp";

/**
 * Uploads images to public storage and reports their URLs.
 *
 * With `value`, it holds one image and shows it. With `multiple`, it is an
 * "add images" area: it shows no preview, takes several files at once (up
 * to `maxFiles`), and calls `onChange` once per uploaded image.
 */
export function ImageDropzone({
  label,
  kind,
  value,
  onChange,
  onPendingChange,
  disabled,
  multiple = false,
  maxFiles,
  storeId,
  className,
}: {
  label: string;
  kind: StoreImageKind;
  /** The store a product photo counts against, for its plan's storage. */
  storeId?: string;
  value: string | null;
  onChange: (url: string | null) => void;
  onPendingChange?: (pending: boolean) => void;
  disabled?: boolean;
  multiple?: boolean;
  /** With `multiple`: the most files one selection may add. */
  maxFiles?: number;
  className?: string;
}) {
  const inputId = useId();
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(selected: File[]) {
    if (selected.length === 0 || disabled || uploading) {
      return;
    }
    let files = multiple ? selected : selected.slice(0, 1);
    let skipped: string | null = null;
    if (maxFiles !== undefined && files.length > maxFiles) {
      skipped =
        maxFiles === 0
          ? "Ya no podés agregar más imágenes."
          : `Solo se agregaron ${maxFiles} ${maxFiles === 1 ? "imagen" : "imágenes"}: llegaste al máximo.`;
      files = files.slice(0, maxFiles);
    }

    const tooLarge = files.find(
      (file) => file.size <= 0 || file.size > maxBytes,
    );
    if (tooLarge) {
      setError(
        files.length > 1
          ? `"${tooLarge.name}" pesa más de 5 MB.`
          : "La imagen puede pesar hasta 5 MB.",
      );
      return;
    }

    setError(skipped);
    if (files.length === 0) {
      return;
    }
    setUploading(true);
    onPendingChange?.(true);

    try {
      // One at a time, so they arrive in the order chosen.
      for (const file of files) {
        const uploaded = await uploadStoreImage(kind, file, storeId);
        onChange(uploaded.url);
      }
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
    <div className={cn("space-y-1.5", className)}>
      {label ? (
        <p className="text-sm font-medium text-brand-ink">{label}</p>
      ) : null}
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
          void upload([...event.dataTransfer.files]);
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
          multiple={multiple}
          className="sr-only"
          disabled={disabled || uploading}
          onChange={(event) => {
            void upload([...(event.target.files ?? [])]);
            event.target.value = "";
          }}
        />
        {value && !multiple ? (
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
                : multiple
                  ? "Arrastrá imágenes o hacé clic para elegirlas"
                  : "Arrastrá una imagen o hacé clic para elegirla"}
            </span>
            <span className="text-xs text-muted-foreground">
              JPG, PNG o WebP. Hasta 5 MB{multiple ? " cada una" : ""}.
            </span>
          </>
        )}
      </label>
      {value && !multiple ? (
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
