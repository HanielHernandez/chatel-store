"use client";

import { Camera, ImagePlus, Trash2 } from "lucide-react";
import Image from "next/image";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { avatarUrl } from "@/lib/avatar";
import { uploadStoreImage } from "@/lib/uploads";
import { cn } from "@/lib/utils";

const maxBytes = 5 * 1024 * 1024;
const accepted = "image/jpeg,image/png,image/webp";

/** A user's picture (or a generated one) as a circle. */
export function UserAvatar({
  name,
  image,
  size,
  className,
}: {
  name: string;
  image: string | null;
  size: number;
  className?: string;
}) {
  return image ? (
    // biome-ignore lint/performance/noImgElement: the picture is an external upload URL
    <img
      src={image}
      alt=""
      width={size}
      height={size}
      className={cn("rounded-full object-cover", className)}
    />
  ) : (
    <Image
      src={avatarUrl(name)}
      alt=""
      width={size}
      height={size}
      className={cn("rounded-full", className)}
    />
  );
}

/**
 * The profile picture as a circle with an edit button that appears on hover
 * (always visible on touch screens and when focused). It opens a dialog to
 * choose, preview and upload a new picture, or to remove the current one.
 */
export function AvatarEditor({
  name,
  image,
  onSave,
}: {
  name: string;
  image: string | null;
  onSave: (url: string | null) => Promise<void>;
}) {
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (preview) {
        URL.revokeObjectURL(preview);
      }
    };
  }, [preview]);

  function reset() {
    setFile(null);
    setPreview(null);
    setError(null);
    setDragging(false);
  }

  function changeOpen(next: boolean) {
    if (pending) {
      return;
    }
    if (!next) {
      reset();
    }
    setOpen(next);
  }

  function choose(next: File | undefined) {
    if (!next || pending) {
      return;
    }
    const allowed =
      next.type === "image/jpeg" ||
      next.type === "image/png" ||
      next.type === "image/webp" ||
      /\.(jpe?g|png|webp)$/i.test(next.name);
    if (!allowed) {
      setError("La imagen debe ser JPG, PNG o WebP.");
      return;
    }
    if (next.size <= 0 || next.size > maxBytes) {
      setError("La imagen puede pesar hasta 5 MB.");
      return;
    }
    setError(null);
    setFile(next);
    setPreview(URL.createObjectURL(next));
  }

  async function run(action: () => Promise<string | null>) {
    setPending(true);
    setError(null);
    try {
      await onSave(await action());
      reset();
      setOpen(false);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo guardar la imagen.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <div className="group/avatar relative size-20 shrink-0 overflow-hidden rounded-full ring-2 ring-white">
        <UserAvatar name={name} image={image} size={80} className="size-20" />
        <button
          type="button"
          aria-label="Cambiar foto de perfil"
          onClick={() => setOpen(true)}
          className="absolute inset-0 flex items-center justify-center bg-brand-ink/55 text-white opacity-0 transition-opacity duration-200 outline-none group-hover/avatar:opacity-100 focus-visible:opacity-100 focus-visible:ring-3 focus-visible:ring-brand/50 [@media(hover:none)]:opacity-100 [@media(hover:none)]:bg-brand-ink/35"
        >
          <Camera aria-hidden className="size-6" />
        </button>
      </div>

      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Foto de perfil</DialogTitle>
            <DialogDescription>
              Elegí una imagen cuadrada para que se vea bien en el círculo.
            </DialogDescription>
          </DialogHeader>
          <label
            htmlFor={inputId}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              choose(event.dataTransfer.files[0]);
            }}
            className={cn(
              "flex cursor-pointer flex-col items-center gap-2 rounded-2xl border border-dashed border-brand-line bg-brand-cream/60 p-5 text-center text-sm transition-colors hover:bg-brand-cream",
              dragging && "border-brand bg-white",
              pending && "pointer-events-none opacity-60",
            )}
          >
            <input
              id={inputId}
              type="file"
              accept={accepted}
              className="sr-only"
              disabled={pending}
              onChange={(event) => {
                choose(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            {preview ? (
              // biome-ignore lint/performance/noImgElement: the preview is a local object URL
              <img
                src={preview}
                alt="Vista previa de tu foto"
                className="size-28 rounded-full object-cover"
              />
            ) : (
              <ImagePlus aria-hidden className="size-6 text-brand" />
            )}
            <span>
              {preview
                ? "Arrastrá otra imagen o hacé clic para cambiarla"
                : "Arrastrá una imagen o hacé clic para elegirla"}
            </span>
            <span className="text-xs text-muted-foreground">
              JPG, PNG o WebP. Hasta 5 MB.
            </span>
          </label>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {image ? (
              <Button
                type="button"
                variant="ghost"
                disabled={pending}
                className="rounded-full text-destructive hover:text-destructive"
                onClick={() => void run(async () => null)}
              >
                <Trash2 aria-hidden data-icon="inline-start" />
                Quitar foto
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                className="rounded-full"
                onClick={() => changeOpen(false)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                disabled={!file || pending}
                className="rounded-full"
                onClick={() =>
                  file &&
                  void run(
                    async () => (await uploadStoreImage("avatar", file)).url,
                  )
                }
              >
                {pending ? "Guardando…" : "Guardar"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
