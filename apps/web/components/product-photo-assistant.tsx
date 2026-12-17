"use client";

import { Camera, ImagePlus, LoaderCircle, Sparkles, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ApiRequestError } from "@/lib/api";
import {
  type ProductSuggestion,
  suggestProductFromPhoto,
} from "@/lib/products";
import { cn } from "@/lib/utils";

const maxBytes = 5 * 1024 * 1024;
const accepted = "image/jpeg,image/png,image/webp";

/** What the owner chose to take from the suggestion. */
export type AppliedSuggestion = {
  suggestion: ProductSuggestion;
  file: File;
  usePrice: boolean;
  variantNames: string[];
};

type State =
  | { step: "idle" }
  | { step: "analyzing"; file: File; preview: string }
  | {
      step: "review";
      file: File;
      preview: string;
      suggestion: ProductSuggestion;
    }
  | { step: "error"; message: string };

function money(value: number, currency: "NIO" | "USD") {
  return `${currency === "USD" ? "US$" : "C$"} ${value.toLocaleString("es-NI", {
    maximumFractionDigits: 2,
  })}`;
}

/**
 * "Create with a photo": the owner takes or picks one photo, the API asks the
 * AI for a name, description, category, attributes and an estimated price,
 * and the owner picks what to put in the form. Nothing is saved here.
 */
export function ProductPhotoAssistant({
  storeId,
  maxVariants,
  disabled,
  onApply,
}: {
  storeId: string;
  /** How many variants can still be added. */
  maxVariants: number;
  disabled?: boolean;
  onApply: (applied: AppliedSuggestion) => void | Promise<void>;
}) {
  const cameraId = useId();
  const galleryId = useId();
  const [state, setState] = useState<State>({ step: "idle" });
  const [usePrice, setUsePrice] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [applying, setApplying] = useState(false);
  const request = useRef(0);

  const preview = "preview" in state ? state.preview : null;
  useEffect(() => {
    return () => {
      if (preview) {
        URL.revokeObjectURL(preview);
      }
    };
  }, [preview]);

  async function analyze(file: File | undefined) {
    if (!file || disabled) {
      return;
    }
    if (!accepted.split(",").includes(file.type) || file.size <= 0) {
      setState({ step: "error", message: "Elegí una foto JPG, PNG o WebP." });
      return;
    }
    if (file.size > maxBytes) {
      setState({ step: "error", message: "La foto puede pesar hasta 5 MB." });
      return;
    }
    const id = ++request.current;
    setState({
      step: "analyzing",
      file,
      preview: URL.createObjectURL(file),
    });
    try {
      const suggestion = await suggestProductFromPhoto(storeId, file);
      if (id !== request.current) {
        return;
      }
      setUsePrice(false);
      setPicked(new Set());
      setState((current) =>
        current.step === "analyzing"
          ? { step: "review", file, preview: current.preview, suggestion }
          : current,
      );
    } catch (caught) {
      if (id !== request.current) {
        return;
      }
      setState({
        step: "error",
        message:
          caught instanceof ApiRequestError && caught.serverMessage
            ? caught.serverMessage
            : "No pudimos analizar la foto. Probá de nuevo.",
      });
    }
  }

  function reset() {
    request.current += 1;
    setState({ step: "idle" });
  }

  function toggle(value: string) {
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(value)) {
        next.delete(value);
      } else if (next.size < maxVariants) {
        next.add(value);
      }
      return next;
    });
  }

  async function apply() {
    if (state.step !== "review" || applying) {
      return;
    }
    setApplying(true);
    try {
      await onApply({
        suggestion: state.suggestion,
        file: state.file,
        usePrice,
        variantNames: [...picked],
      });
      reset();
    } finally {
      setApplying(false);
    }
  }

  const busy = state.step === "analyzing";

  return (
    <section
      aria-labelledby="photo-assistant-title"
      className="rounded-3xl border border-brand/30 bg-gradient-to-br from-white to-brand-cream px-5 py-6 shadow-[0_10px_30px_rgba(38,58,53,0.06)] sm:px-7"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-brand text-white">
          <Sparkles aria-hidden="true" className="size-5" />
        </span>
        <div className="space-y-1">
          <h2 id="photo-assistant-title" className="font-serif text-2xl">
            Creá tu producto con una foto
          </h2>
          <p className="text-sm text-muted-foreground">
            Sacá o elegí una foto y la IA propone el nombre, la descripción y la
            categoría. Vos revisás todo antes de guardar.
          </p>
        </div>
      </div>

      <div className="mt-4" aria-live="polite">
        {state.step === "idle" || state.step === "error" ? (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label
                htmlFor={cameraId}
                className={cn(
                  "flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-brand/90 focus-within:ring-2 focus-within:ring-brand focus-within:ring-offset-2",
                  disabled && "pointer-events-none opacity-60",
                )}
              >
                <Camera aria-hidden="true" className="size-5" />
                Tomar foto
                <input
                  id={cameraId}
                  type="file"
                  accept={accepted}
                  capture="environment"
                  className="sr-only"
                  disabled={disabled}
                  onChange={(event) => {
                    void analyze(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />
              </label>
              <label
                htmlFor={galleryId}
                className={cn(
                  "flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-brand-line bg-white px-4 py-3 text-sm font-medium text-brand-ink transition-colors hover:bg-brand-cream focus-within:ring-2 focus-within:ring-brand focus-within:ring-offset-2",
                  disabled && "pointer-events-none opacity-60",
                )}
              >
                <ImagePlus aria-hidden="true" className="size-5" />
                Elegir de la galería
                <input
                  id={galleryId}
                  type="file"
                  accept={accepted}
                  className="sr-only"
                  disabled={disabled}
                  onChange={(event) => {
                    void analyze(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />
              </label>
            </div>
            <p className="text-xs text-muted-foreground">
              Tip: una foto con buena luz y un solo producto da mejores
              resultados. JPG, PNG o WebP, hasta 5 MB.
            </p>
            {state.step === "error" ? (
              <p role="alert" className="text-sm text-destructive">
                {state.message}
              </p>
            ) : null}
          </div>
        ) : null}

        {busy ? (
          <div className="flex items-center gap-4 rounded-2xl border border-brand-line bg-white p-3">
            {/* biome-ignore lint/performance/noImgElement: local preview of the chosen file */}
            <img
              src={state.preview}
              alt="Foto elegida"
              className="size-20 shrink-0 rounded-xl object-cover"
            />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="flex items-center gap-2 text-sm font-medium text-brand-ink">
                <LoaderCircle
                  aria-hidden="true"
                  className="size-4 animate-spin motion-reduce:animate-none"
                />
                Analizando tu foto…
              </p>
              <div className="h-2 w-3/4 animate-pulse rounded-full bg-brand-line motion-reduce:animate-none" />
              <div className="h-2 w-1/2 animate-pulse rounded-full bg-brand-line motion-reduce:animate-none" />
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={reset}>
              Cancelar
            </Button>
          </div>
        ) : null}

        {state.step === "review" ? (
          <Review
            state={state}
            usePrice={usePrice}
            setUsePrice={setUsePrice}
            picked={picked}
            toggle={toggle}
            maxVariants={maxVariants}
            applying={applying}
            disabled={disabled}
            onApply={apply}
            onDiscard={reset}
          />
        ) : null}
      </div>
    </section>
  );
}

function Chip({
  label,
  on,
  disabled,
  onClick,
}: {
  label: string;
  on: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "min-h-10 rounded-full border px-4 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50",
        on
          ? "border-brand bg-brand text-white"
          : "border-brand-line bg-white text-brand-ink hover:bg-brand-cream",
      )}
    >
      {label}
    </button>
  );
}

function Review({
  state,
  usePrice,
  setUsePrice,
  picked,
  toggle,
  maxVariants,
  applying,
  disabled,
  onApply,
  onDiscard,
}: {
  state: { preview: string; suggestion: ProductSuggestion };
  usePrice: boolean;
  setUsePrice: (value: boolean) => void;
  picked: Set<string>;
  toggle: (value: string) => void;
  maxVariants: number;
  applying: boolean;
  disabled?: boolean;
  onApply: () => void;
  onDiscard: () => void;
}) {
  const { suggestion, preview } = state;
  const found = suggestion.name !== "";
  const options = [...suggestion.sizes, ...suggestion.colors];

  return (
    <div className="space-y-4 rounded-2xl border border-brand-line bg-white p-4">
      <div className="flex gap-4">
        {/* biome-ignore lint/performance/noImgElement: local preview of the chosen file */}
        <img
          src={preview}
          alt="Foto elegida"
          className="size-24 shrink-0 rounded-xl object-cover"
        />
        <div className="min-w-0 space-y-1">
          {found ? (
            <>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Nombre sugerido
              </p>
              <p className="text-lg font-semibold break-words text-brand-ink">
                {suggestion.name}
              </p>
              {suggestion.category ? (
                <p className="text-sm text-muted-foreground">
                  Categoría: {suggestion.category.name}
                  {suggestion.category.id ? "" : " (nueva)"}
                </p>
              ) : null}
              {suggestion.brand ? (
                <p className="text-sm text-muted-foreground">
                  Marca: {suggestion.brand}
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-brand-ink">
              No pudimos reconocer un producto en esta foto. Probá con otra
              donde se vea mejor.
            </p>
          )}
        </div>
      </div>

      {found && suggestion.confidence === "low" ? (
        <p
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
        >
          No estamos muy seguros de esta sugerencia. Revisala con cuidado.
        </p>
      ) : null}

      {found && suggestion.description ? (
        <p className="rounded-xl bg-brand-cream px-3 py-2 text-sm text-brand-ink">
          {suggestion.description}
        </p>
      ) : null}

      {found && suggestion.suggestedPrice !== null ? (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-brand-line px-3 py-2 text-sm">
          <input
            type="checkbox"
            checked={usePrice}
            onChange={(event) => setUsePrice(event.target.checked)}
            className="size-5 accent-[var(--color-brand)]"
          />
          <span>
            Usar el precio estimado{" "}
            <strong>
              {money(suggestion.suggestedPrice, suggestion.currency)}
            </strong>
            <span className="block text-xs text-muted-foreground">
              Es solo una referencia: ponelo según tus costos.
            </span>
          </span>
        </label>
      ) : null}

      {found && options.length > 0 && maxVariants > 0 ? (
        <div className="space-y-2">
          <p className="text-sm font-medium text-brand-ink">
            Variantes detectadas{" "}
            <span className="font-normal text-muted-foreground">
              (tocá las que quieras agregar)
            </span>
          </p>
          <div className="flex flex-wrap gap-2">
            {options.map((option) => (
              <Chip
                key={option}
                label={option}
                on={picked.has(option)}
                disabled={!picked.has(option) && picked.size >= maxVariants}
                onClick={() => toggle(option)}
              />
            ))}
          </div>
        </div>
      ) : null}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          className="h-11 rounded-full bg-white px-5"
          onClick={onDiscard}
          disabled={applying}
        >
          <X aria-hidden="true" />
          {found ? "Descartar" : "Probar otra foto"}
        </Button>
        {found ? (
          <Button
            type="button"
            className="h-11 rounded-full px-6"
            onClick={onApply}
            disabled={applying || disabled}
          >
            {applying ? "Aplicando…" : "Usar en el formulario"}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
