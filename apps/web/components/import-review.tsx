"use client";

import {
  ArrowRight,
  CircleAlert,
  FileSpreadsheet,
  Link2,
  Sparkles,
} from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  confirmImport,
  conflictItems,
  fieldLabels,
  type ImportConfirmResult,
  type ImportItem,
  type ImportItemAction,
  type ImportItemData,
  type ImportItemField,
  type ImportJobDetail,
  importErrorMessage,
  updateImportItem,
} from "@/lib/imports";
import { parseTypedNumber } from "@/lib/products";
import { cn } from "@/lib/utils";

const pageSize = 50;

type CellKind = "text" | "price" | "stock";

function display(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

function EditableCell({
  label,
  kind,
  value,
  invalid,
  disabled,
  className,
  onSave,
}: {
  label: string;
  kind: CellKind;
  value: unknown;
  invalid: boolean;
  disabled: boolean;
  className?: string;
  onSave: (value: string | number | null) => void;
}) {
  const [draft, setDraft] = useState(display(value));
  const [problem, setProblem] = useState<string | null>(null);

  function commit() {
    let next: string | number | null;
    if (kind === "text") {
      next = draft.trim() || null;
    } else {
      const parsed = parseTypedNumber(draft);
      if (parsed === "invalid") {
        setProblem("Escribí un número.");
        return;
      }
      if (kind === "stock" && parsed !== null && !Number.isInteger(parsed)) {
        setProblem("Escribí un número entero.");
        return;
      }
      next = parsed;
    }
    setProblem(null);
    if (display(next) !== display(value)) {
      onSave(next);
    }
  }

  return (
    <div className="space-y-1">
      <Input
        aria-label={label}
        aria-invalid={invalid || problem !== null}
        inputMode={kind === "text" ? undefined : "decimal"}
        value={draft}
        disabled={disabled}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.currentTarget.blur();
          }
          if (event.key === "Escape") {
            setDraft(display(value));
            setProblem(null);
          }
        }}
        className={cn("h-8 rounded-lg bg-white", className)}
      />
      {problem ? <p className="text-xs text-destructive">{problem}</p> : null}
    </div>
  );
}

/** The same category however it is written: case, accents, spacing. */
function categoryKey(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const actionLabels: Record<ImportItemAction, string> = {
  create: "Crear nuevo",
  update: "Actualizar",
  skip: "Omitir",
};

function MappingBanner({ job }: { job: ImportJobDetail }) {
  const mapping = job.columnMapping;
  if (!mapping) {
    return null;
  }
  const fields = Object.keys(fieldLabels) as ImportItemField[];
  const read = fields.filter((field) => mapping.fields[field]);
  const missing = fields.filter((field) => !mapping.fields[field]);

  return (
    <div className="flex gap-3 rounded-2xl border border-brand-peach bg-brand-cream px-4 py-3 text-sm">
      <FileSpreadsheet
        aria-hidden="true"
        className="mt-0.5 size-5 shrink-0 text-brand"
      />
      <div className="space-y-1.5">
        <p className="font-medium text-brand-ink">Así leímos tu hoja</p>
        {read.length > 0 ? (
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {read.map((field) => (
              <li key={field}>
                Columna <strong>“{mapping.fields[field]}”</strong> como{" "}
                {fieldLabels[field]}
              </li>
            ))}
          </ul>
        ) : (
          <p>No reconocimos ninguna columna.</p>
        )}
        {missing.length > 0 ? (
          <p className="text-muted-foreground">
            Sin columna para:{" "}
            {missing.map((field) => fieldLabels[field]).join(", ")}.
            {missing.includes("currency")
              ? " La moneda se tomó del precio cuando decía C$ o US$."
              : ""}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function ImportReview({
  job,
  onChange,
  onReload,
  onConfirmed,
}: {
  job: ImportJobDetail;
  onChange: (job: ImportJobDetail) => void;
  onReload: () => Promise<unknown>;
  onConfirmed: (result: ImportConfirmResult) => void;
}) {
  const [saving, setSaving] = useState<Set<string>>(new Set());
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [conflicts, setConflicts] = useState<Record<string, string>>({});
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [page, setPage] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const counts = useMemo(() => {
    const active = job.items.filter((item) => item.action !== "skip");
    const ready = active.filter((item) => item.valid);
    // Categories confirming will create: one per name, however it's written.
    const newCategories = new Set(
      ready.flatMap((item) =>
        item.categoryStatus === "new" && typeof item.data.category === "string"
          ? [categoryKey(item.data.category)]
          : [],
      ),
    );
    return {
      ready: ready.length,
      creates: ready.filter((item) => item.action === "create").length,
      updates: ready.filter((item) => item.action === "update").length,
      invalid: active.length - ready.length,
      skipped: job.items.length - active.length,
      newCategories: newCategories.size,
    };
  }, [job.items]);

  const visible = onlyErrors
    ? job.items.filter(
        (item) => (!item.valid && item.action !== "skip") || conflicts[item.id],
      )
    : job.items;
  const pages = Math.max(1, Math.ceil(visible.length / pageSize));
  const current = Math.min(page, pages - 1);
  const shown = visible.slice(current * pageSize, (current + 1) * pageSize);

  async function save(
    item: ImportItem,
    body: { data?: ImportItemData; action?: ImportItemAction },
  ) {
    setSaving((set) => new Set(set).add(item.id));
    setRowErrors(({ [item.id]: _, ...rest }) => rest);
    setConflicts(({ [item.id]: _, ...rest }) => rest);
    try {
      const updated = await updateImportItem(job.id, item.id, body);
      // A SKU or action change can flag or clear other rows: reload them.
      // So can a category: whether it is new depends on the store's list.
      if (
        body.action !== undefined ||
        (body.data && ("sku" in body.data || "category" in body.data))
      ) {
        await onReload();
      } else {
        onChange({
          ...job,
          items: job.items.map((other) =>
            other.id === updated.id ? updated : other,
          ),
        });
      }
    } catch (caught) {
      setRowErrors((errors) => ({
        ...errors,
        [item.id]: importErrorMessage(caught, "No se pudo guardar el cambio."),
      }));
    } finally {
      setSaving((set) => {
        const next = new Set(set);
        next.delete(item.id);
        return next;
      });
    }
  }

  async function confirm() {
    setConfirming(true);
    setConfirmError(null);
    try {
      onConfirmed(await confirmImport(job.id));
    } catch (caught) {
      const items = conflictItems(caught);
      setConflicts(
        Object.fromEntries(items.map((item) => [item.itemId, item.message])),
      );
      setConfirmError(
        importErrorMessage(caught, "No se pudo confirmar la importación."),
      );
      if (items.length > 0) {
        setOnlyErrors(true);
        setPage(0);
      }
    } finally {
      setConfirming(false);
    }
  }

  const busy = saving.size > 0 || confirming;

  return (
    <div className="space-y-5">
      <MappingBanner job={job} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {job.items.length.toLocaleString("es-NI")} productos encontrados ·{" "}
          <span className="text-brand-ink">{counts.ready} listos</span>
          {counts.invalid > 0 ? (
            <>
              {" · "}
              <span className="text-destructive">
                {counts.invalid} con errores
              </span>
            </>
          ) : null}
          {counts.skipped > 0 ? ` · ${counts.skipped} omitidos` : null}
        </p>
        <div className="flex gap-1 rounded-full border border-brand-line bg-white p-1">
          {[
            { value: false, label: "Todos" },
            { value: true, label: "Con errores" },
          ].map((option) => (
            <Button
              key={option.label}
              type="button"
              size="sm"
              variant={onlyErrors === option.value ? "default" : "ghost"}
              aria-pressed={onlyErrors === option.value}
              className="rounded-full px-3"
              onClick={() => {
                setOnlyErrors(option.value);
                setPage(0);
              }}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </div>

      {job.items.length === 0 ? (
        <div className="rounded-3xl border border-brand-line bg-white px-6 py-10 text-center text-muted-foreground">
          No encontramos productos en este archivo.
        </div>
      ) : (
        <div className="rounded-3xl border border-brand-line bg-white shadow-[0_10px_30px_rgba(38,58,53,0.06)]">
          <Table className="min-w-[1220px]">
            <TableHeader>
              <TableRow>
                <TableHead className="w-14 pl-4">
                  {job.kind === "sheet" ? "Fila" : "#"}
                </TableHead>
                <TableHead className="min-w-56">Nombre</TableHead>
                <TableHead className="min-w-48">Descripción</TableHead>
                <TableHead className="w-28">Precio</TableHead>
                <TableHead className="w-32">Moneda</TableHead>
                <TableHead className="w-32">Código</TableHead>
                <TableHead className="w-24">Existencia</TableHead>
                <TableHead className="w-44">Categoría</TableHead>
                <TableHead className="w-40 pr-4">Acción</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((item) => {
                const skipped = item.action === "skip";
                const problems = [
                  ...(skipped ? [] : (item.errors ?? [])),
                  ...(conflicts[item.id]
                    ? [{ path: "", message: conflicts[item.id] as string }]
                    : []),
                  ...(rowErrors[item.id]
                    ? [{ path: "", message: rowErrors[item.id] as string }]
                    : []),
                ];
                const flagged =
                  (!item.valid && !skipped) || problems.length > 0;
                const fieldInvalid = (field: ImportItemField) =>
                  !skipped &&
                  (item.errors ?? []).some((error) => error.path === field);
                const disabled = saving.has(item.id) || confirming;
                const cell = (
                  field: ImportItemField,
                  kind: CellKind,
                  className?: string,
                ) => (
                  <EditableCell
                    key={`${item.id}-${field}-${display(item.data[field])}`}
                    label={`${fieldLabels[field]}, producto ${item.position + 1}`}
                    kind={kind}
                    value={item.data[field]}
                    invalid={fieldInvalid(field)}
                    disabled={disabled}
                    className={className}
                    onSave={(value) => save(item, { data: { [field]: value } })}
                  />
                );

                return (
                  <Fragment key={item.id}>
                    <TableRow
                      className={cn(
                        "align-top",
                        flagged &&
                          "bg-destructive/5 hover:bg-destructive/10 [&>td:first-child]:border-l-4 [&>td:first-child]:border-l-destructive",
                        skipped && "opacity-60",
                        problems.length > 0 && "border-b-0",
                      )}
                    >
                      <TableCell className="pl-4 pt-3 text-muted-foreground">
                        {item.sourceRow ?? item.position + 1}
                      </TableCell>
                      <TableCell className="space-y-1.5">
                        {cell("name", "text")}
                        {item.matchedProduct && item.action !== "create" ? (
                          <Badge
                            variant="outline"
                            className="max-w-full border-brand-line bg-brand-cream text-brand-ink"
                            title={item.matchedProduct.name}
                          >
                            <Link2 aria-hidden="true" />
                            <span className="truncate">
                              Coincide con “{item.matchedProduct.name}”
                            </span>
                          </Badge>
                        ) : null}
                      </TableCell>
                      <TableCell>{cell("description", "text")}</TableCell>
                      <TableCell>{cell("price", "price")}</TableCell>
                      <TableCell>
                        <Select
                          value={
                            item.data.currency === "NIO" ||
                            item.data.currency === "USD"
                              ? item.data.currency
                              : null
                          }
                          disabled={disabled}
                          onValueChange={(value) =>
                            save(item, { data: { currency: value ?? null } })
                          }
                        >
                          <SelectTrigger
                            aria-label={`moneda, producto ${item.position + 1}`}
                            aria-invalid={fieldInvalid("currency")}
                            size="sm"
                            className="w-full bg-white"
                          >
                            <SelectValue placeholder="Elegí">
                              {(value: string | null) =>
                                value === "NIO"
                                  ? "C$ córdobas"
                                  : value === "USD"
                                    ? "US$ dólares"
                                    : "Elegí"
                              }
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="NIO">C$ córdobas</SelectItem>
                            <SelectItem value="USD">US$ dólares</SelectItem>
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell>{cell("sku", "text")}</TableCell>
                      <TableCell>{cell("stock", "stock")}</TableCell>
                      <TableCell className="space-y-1.5">
                        {cell("category", "text")}
                        {item.categoryStatus === "new" && !skipped ? (
                          <Badge
                            variant="outline"
                            className="border-brand-peach bg-brand-cream text-brand-ink"
                            title="Se creará al confirmar"
                          >
                            <Sparkles aria-hidden="true" />
                            Nueva
                          </Badge>
                        ) : null}
                        {item.categoryChange && !skipped ? (
                          <p className="flex flex-wrap items-center gap-1 text-xs text-amber-700">
                            <span className="line-through">
                              {item.categoryChange.from}
                            </span>
                            <ArrowRight
                              aria-label="cambia a"
                              className="size-3"
                            />
                            <span>{item.categoryChange.to}</span>
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell className="pr-4">
                        <Select
                          value={item.action}
                          disabled={disabled}
                          onValueChange={(value) => {
                            if (value && value !== item.action) {
                              void save(item, {
                                action: value as ImportItemAction,
                              });
                            }
                          }}
                        >
                          <SelectTrigger
                            aria-label={`acción, producto ${item.position + 1}`}
                            size="sm"
                            className="w-full bg-white"
                          >
                            <SelectValue>
                              {(value: ImportItemAction) => actionLabels[value]}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="create">
                              {actionLabels.create}
                            </SelectItem>
                            <SelectItem
                              value="update"
                              disabled={!item.matchedProduct}
                            >
                              {actionLabels.update}
                            </SelectItem>
                            <SelectItem value="skip">
                              {actionLabels.skip}
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </TableCell>
                    </TableRow>
                    {problems.length > 0 ? (
                      <TableRow className="bg-destructive/5 hover:bg-destructive/5 [&>td:first-child]:border-l-4 [&>td:first-child]:border-l-destructive">
                        <TableCell />
                        <TableCell colSpan={8} className="pt-0 pb-3">
                          <ul className="space-y-0.5 text-sm text-destructive">
                            {problems.map((problem) => (
                              <li
                                key={`${problem.path}-${problem.message}`}
                                className="flex items-start gap-1.5"
                              >
                                <CircleAlert
                                  aria-hidden="true"
                                  className="mt-0.5 size-3.5 shrink-0"
                                />
                                {problem.message}
                              </li>
                            ))}
                          </ul>
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
          {pages > 1 ? (
            <div className="flex items-center justify-between gap-3 border-t border-brand-line px-4 py-3 text-sm">
              <span className="text-muted-foreground">
                Página {current + 1} de {pages}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={current === 0}
                  onClick={() => setPage(current - 1)}
                >
                  Anterior
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={current >= pages - 1}
                  onClick={() => setPage(current + 1)}
                >
                  Siguiente
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      )}

      <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-line bg-white/95 px-4 py-3 shadow-[0_10px_30px_rgba(38,58,53,0.12)] backdrop-blur">
        <div className="text-sm">
          {confirmError ? (
            <p role="alert" className="text-destructive">
              {confirmError}
            </p>
          ) : (
            <p className="text-muted-foreground">
              {counts.ready === 0
                ? "Corregí los productos con errores o elegí cuáles crear."
                : `Se crearán ${counts.creates} y se actualizarán ${counts.updates}. Todos quedarán activos.`}
              {counts.ready > 0 && counts.newCategories > 0
                ? ` También se ${counts.newCategories === 1 ? "creará 1 categoría nueva" : `crearán ${counts.newCategories} categorías nuevas`}.`
                : ""}
              {counts.invalid > 0
                ? ` ${counts.invalid} con errores no se guardarán.`
                : ""}
            </p>
          )}
        </div>
        <Button
          type="button"
          disabled={busy || counts.ready === 0}
          onClick={confirm}
          className="h-11 rounded-full px-6"
        >
          {confirming
            ? "Confirmando…"
            : `Confirmar ${counts.ready.toLocaleString("es-NI")} ${counts.ready === 1 ? "producto" : "productos"}`}
        </Button>
      </div>
    </div>
  );
}
