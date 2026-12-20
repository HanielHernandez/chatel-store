"use client";

import {
  ArrowRight,
  CircleAlert,
  CornerDownRight,
  FileSpreadsheet,
  Layers,
  Link2,
  Sparkles,
  Unlink,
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
  groupImportItems,
  type ImportConfirmResult,
  type ImportItem,
  type ImportItemAction,
  type ImportItemData,
  type ImportItemField,
  type ImportJobDetail,
  importErrorMessage,
  productLevelFields,
  ungroupImportItems,
  updateImportItem,
} from "@/lib/imports";
import { formatProductPrice, parseTypedNumber } from "@/lib/products";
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
        {mapping.fields.variant ? (
          <p>
            Columna <strong>“{mapping.fields.variant}”</strong> como
            presentación: las filas con el mismo nombre se agruparon como
            variantes.
          </p>
        ) : null}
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

function SelectBox({
  label,
  checked,
  indeterminate = false,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={checked}
      disabled={disabled}
      ref={(element) => {
        if (element) {
          element.indeterminate = indeterminate;
        }
      }}
      onChange={(event) => onChange(event.target.checked)}
      className="mt-2 size-4 cursor-pointer rounded accent-brand disabled:cursor-not-allowed"
    />
  );
}

/**
 * What the table shows: an item that is a product of its own, or a group
 * of items that become one product with a variant each, at the place of
 * its first item.
 */
type Unit =
  | { kind: "item"; key: string; item: ImportItem }
  | { kind: "group"; key: string; items: ImportItem[] };

function buildUnits(items: ImportItem[]): Unit[] {
  const units: Unit[] = [];
  const groups = new Map<string, ImportItem[]>();
  for (const item of items) {
    if (item.groupId === null) {
      units.push({ kind: "item", key: item.id, item });
      continue;
    }
    const members = groups.get(item.groupId);
    if (members) {
      members.push(item);
    } else {
      const list = [item];
      groups.set(item.groupId, list);
      units.push({ kind: "group", key: item.groupId, items: list });
    }
  }
  return units;
}

function unitItems(unit: Unit): ImportItem[] {
  return unit.kind === "item" ? [unit.item] : unit.items;
}

const isProductField = (path: string) =>
  (productLevelFields as string[]).includes(path);

type Problem = { path: string; message: string };

function ProblemsRow({ problems }: { problems: Problem[] }) {
  return (
    <TableRow className="bg-destructive/5 hover:bg-destructive/5 [&>td:first-child]:border-l-4 [&>td:first-child]:border-l-destructive">
      <TableCell colSpan={2} />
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
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [grouping, setGrouping] = useState(false);
  const [groupError, setGroupError] = useState<string | null>(null);

  const units = useMemo(() => buildUnits(job.items), [job.items]);

  const counts = useMemo(() => {
    let creates = 0;
    let updates = 0;
    let variants = 0;
    let invalid = 0;
    const newCategories = new Set<string>();
    for (const unit of units) {
      const active = unitItems(unit).filter((item) => item.action !== "skip");
      const ready = active.filter((item) => item.valid);
      invalid += active.length - ready.length;
      const lead = ready[0];
      if (!lead) {
        continue;
      }
      if (lead.action === "update") {
        updates += 1;
      } else {
        creates += 1;
      }
      if (unit.kind === "group" && ready.length > 1) {
        variants += ready.length;
      }
      // Categories confirming will create: one per name, however it's written.
      if (
        lead.categoryStatus === "new" &&
        typeof lead.data.category === "string"
      ) {
        newCategories.add(categoryKey(lead.data.category));
      }
    }
    return {
      ready: creates + updates,
      creates,
      updates,
      variants,
      invalid,
      skipped: job.items.filter((item) => item.action === "skip").length,
      newCategories: newCategories.size,
      groups: units.filter((unit) => unit.kind === "group").length,
    };
  }, [units, job.items]);

  const isFlagged = (item: ImportItem) =>
    (!item.valid && item.action !== "skip") || Boolean(conflicts[item.id]);
  const visible = onlyErrors
    ? units.filter((unit) => unitItems(unit).some(isFlagged))
    : units;
  const pages = Math.max(1, Math.ceil(visible.length / pageSize));
  const current = Math.min(page, pages - 1);
  const shown = visible.slice(current * pageSize, (current + 1) * pageSize);

  const selectedItems = job.items.filter((item) => selected.has(item.id));
  const selectedGrouped = selectedItems.filter((item) => item.groupId !== null);

  function toggle(ids: string[], on: boolean) {
    setSelected((set) => {
      const next = new Set(set);
      for (const id of ids) {
        if (on) {
          next.add(id);
        } else {
          next.delete(id);
        }
      }
      return next;
    });
  }

  async function save(
    item: ImportItem,
    body: {
      data?: ImportItemData;
      action?: ImportItemAction;
      variantName?: string | null;
    },
  ) {
    setSaving((set) => new Set(set).add(item.id));
    setRowErrors(({ [item.id]: _, ...rest }) => rest);
    setConflicts(({ [item.id]: _, ...rest }) => rest);
    try {
      const updated = await updateImportItem(job.id, item.id, body);
      // A SKU or action change can flag or clear other rows: reload them.
      // So can a category: whether it is new depends on the store's list.
      // An edit in a group reaches the group's other items.
      if (
        item.groupId !== null ||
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

  async function regroup(
    change: () => Promise<ImportJobDetail>,
    fallback: string,
  ) {
    setGrouping(true);
    setGroupError(null);
    setConflicts({});
    try {
      onChange(await change());
      setSelected(new Set());
    } catch (caught) {
      setGroupError(importErrorMessage(caught, fallback));
    } finally {
      setGrouping(false);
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

  const busy = saving.size > 0 || confirming || grouping;

  function problemsOf(item: ImportItem, keep: (path: string) => boolean) {
    const skipped = item.action === "skip";
    return [
      ...(skipped ? [] : (item.errors ?? [])).filter((error) =>
        keep(error.path),
      ),
      ...(conflicts[item.id]
        ? [{ path: "", message: conflicts[item.id] as string }]
        : []),
      ...(rowErrors[item.id]
        ? [{ path: "", message: rowErrors[item.id] as string }]
        : []),
    ];
  }

  function cellFor(item: ImportItem, label: string) {
    const skipped = item.action === "skip";
    const disabled = saving.has(item.id) || confirming || grouping;
    const fieldInvalid = (field: string) =>
      !skipped && (item.errors ?? []).some((error) => error.path === field);
    return (field: ImportItemField, kind: CellKind, className?: string) => (
      <EditableCell
        key={`${item.id}-${field}-${display(item.data[field])}`}
        label={`${fieldLabels[field]}, ${label}`}
        kind={kind}
        value={item.data[field]}
        invalid={fieldInvalid(field)}
        disabled={disabled}
        className={className}
        onSave={(value) => save(item, { data: { [field]: value } })}
      />
    );
  }

  function currencySelect(item: ImportItem, label: string) {
    const skipped = item.action === "skip";
    return (
      <Select
        value={
          item.data.currency === "NIO" || item.data.currency === "USD"
            ? item.data.currency
            : null
        }
        disabled={saving.has(item.id) || confirming || grouping}
        onValueChange={(value) =>
          save(item, { data: { currency: value ?? null } })
        }
      >
        <SelectTrigger
          aria-label={`moneda, ${label}`}
          aria-invalid={
            !skipped &&
            (item.errors ?? []).some((error) => error.path === "currency")
          }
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
    );
  }

  function actionSelect(item: ImportItem, label: string) {
    return (
      <Select
        value={item.action}
        disabled={saving.has(item.id) || confirming || grouping}
        onValueChange={(value) => {
          if (value && value !== item.action) {
            void save(item, { action: value as ImportItemAction });
          }
        }}
      >
        <SelectTrigger
          aria-label={`acción, ${label}`}
          size="sm"
          className="w-full bg-white"
        >
          <SelectValue>
            {(value: ImportItemAction) => actionLabels[value]}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="create">{actionLabels.create}</SelectItem>
          <SelectItem value="update" disabled={!item.matchedProduct}>
            {actionLabels.update}
          </SelectItem>
          <SelectItem value="skip">{actionLabels.skip}</SelectItem>
        </SelectContent>
      </Select>
    );
  }

  function categoryCell(item: ImportItem, label: string) {
    const skipped = item.action === "skip";
    return (
      <TableCell className="space-y-1.5">
        {cellFor(item, label)("category", "text")}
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
            <span className="line-through">{item.categoryChange.from}</span>
            <ArrowRight aria-label="cambia a" className="size-3" />
            <span>{item.categoryChange.to}</span>
          </p>
        ) : null}
      </TableCell>
    );
  }

  function matchBadge(item: ImportItem) {
    return item.matchedProduct && item.action !== "create" ? (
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
    ) : null;
  }

  const flaggedRow =
    "bg-destructive/5 hover:bg-destructive/10 [&>td:first-child]:border-l-4 [&>td:first-child]:border-l-destructive";

  function renderItem(item: ImportItem) {
    const label = `producto ${item.position + 1}`;
    const skipped = item.action === "skip";
    const problems = problemsOf(item, () => true);
    const flagged = (!item.valid && !skipped) || problems.length > 0;
    const cell = cellFor(item, label);
    return (
      <Fragment key={item.id}>
        <TableRow
          className={cn(
            "align-top",
            flagged && flaggedRow,
            skipped && "opacity-60",
            problems.length > 0 && "border-b-0",
          )}
        >
          <TableCell className="pl-4">
            <SelectBox
              label={`Elegir ${label}`}
              checked={selected.has(item.id)}
              disabled={busy}
              onChange={(on) => toggle([item.id], on)}
            />
          </TableCell>
          <TableCell className="pt-3 text-muted-foreground">
            {item.sourceRow ?? item.position + 1}
          </TableCell>
          <TableCell className="space-y-1.5">
            {cell("name", "text")}
            {matchBadge(item)}
          </TableCell>
          <TableCell>{cell("description", "text")}</TableCell>
          <TableCell>{cell("price", "price")}</TableCell>
          <TableCell>{currencySelect(item, label)}</TableCell>
          <TableCell>{cell("sku", "text")}</TableCell>
          <TableCell>{cell("stock", "stock")}</TableCell>
          {categoryCell(item, label)}
          <TableCell className="pr-4">{actionSelect(item, label)}</TableCell>
        </TableRow>
        {problems.length > 0 ? <ProblemsRow problems={problems} /> : null}
      </Fragment>
    );
  }

  function renderGroup(groupKey: string, items: ImportItem[]) {
    const lead = items[0] as ImportItem;
    const name =
      typeof lead.data.name === "string" && lead.data.name.trim() !== ""
        ? lead.data.name
        : "producto";
    const label = `“${name}”`;
    const skipped = lead.action === "skip";
    const cell = cellFor(lead, label);
    // Product fields are the same on every item: show their errors once.
    const seen = new Set<string>();
    const headerProblems = items
      .flatMap((item) =>
        (skipped ? [] : (item.errors ?? [])).filter((error) =>
          isProductField(error.path),
        ),
      )
      .concat(
        conflicts[lead.id]
          ? [{ path: "", message: conflicts[lead.id] as string }]
          : [],
      )
      .filter((problem) => {
        const key = `${problem.path}-${problem.message}`;
        if (seen.has(key)) {
          return false;
        }
        seen.add(key);
        return true;
      });
    const prices = items
      .map((item) => item.data.price)
      .filter((price): price is number => typeof price === "number");
    const currency =
      lead.data.currency === "NIO" || lead.data.currency === "USD"
        ? lead.data.currency
        : null;
    const ids = items.map((item) => item.id);
    const chosen = ids.filter((id) => selected.has(id)).length;

    return (
      <Fragment key={groupKey}>
        <TableRow
          className={cn(
            "align-top bg-brand-cream/60 hover:bg-brand-cream/80",
            headerProblems.length > 0 && flaggedRow,
            skipped && "opacity-60",
            headerProblems.length > 0 && "border-b-0",
          )}
        >
          <TableCell className="pl-4">
            <SelectBox
              label={`Elegir las variantes de ${label}`}
              checked={chosen === ids.length}
              indeterminate={chosen > 0 && chosen < ids.length}
              disabled={busy}
              onChange={(on) => toggle(ids, on)}
            />
          </TableCell>
          <TableCell />
          <TableCell className="space-y-1.5">
            {cell("name", "text")}
            <Badge
              variant="outline"
              className="border-brand-peach bg-white text-brand-ink"
            >
              <Layers aria-hidden="true" />
              {items.length} variantes
            </Badge>
            {matchBadge(lead)}
          </TableCell>
          <TableCell>{cell("description", "text")}</TableCell>
          <TableCell className="pt-3 text-sm text-muted-foreground">
            {prices.length > 0
              ? `Desde ${formatProductPrice(Math.min(...prices), currency)}`
              : "—"}
          </TableCell>
          <TableCell>{currencySelect(lead, label)}</TableCell>
          <TableCell>{cell("sku", "text")}</TableCell>
          <TableCell
            className="pt-3 text-sm text-muted-foreground"
            title="Cada variante lleva su existencia"
          >
            Por variante
          </TableCell>
          {categoryCell(lead, label)}
          <TableCell className="space-y-1.5 pr-4">
            {actionSelect(lead, label)}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              className="w-full justify-start"
              onClick={() =>
                regroup(
                  () => ungroupImportItems(job.id, ids),
                  "No se pudieron separar las variantes.",
                )
              }
            >
              <Unlink aria-hidden="true" />
              Separar todas
            </Button>
          </TableCell>
        </TableRow>
        {headerProblems.length > 0 ? (
          <ProblemsRow problems={headerProblems} />
        ) : null}
        {items.map((item) => {
          const variantLabel = `variante ${item.variantName ?? item.position + 1} de ${label}`;
          const problems = problemsOf(item, (path) => !isProductField(path));
          const flagged = problems.length > 0;
          const variantCell = cellFor(item, variantLabel);
          const disabled = saving.has(item.id) || confirming || grouping;
          return (
            <Fragment key={item.id}>
              <TableRow
                className={cn(
                  "align-top",
                  flagged && flaggedRow,
                  skipped && "opacity-60",
                  flagged && "border-b-0",
                )}
              >
                <TableCell className="pl-4">
                  <SelectBox
                    label={`Elegir ${variantLabel}`}
                    checked={selected.has(item.id)}
                    disabled={busy}
                    onChange={(on) => toggle([item.id], on)}
                  />
                </TableCell>
                <TableCell className="pt-3 text-muted-foreground">
                  {item.sourceRow ?? item.position + 1}
                </TableCell>
                <TableCell>
                  <div className="flex items-start gap-2 pl-3">
                    <CornerDownRight
                      aria-hidden="true"
                      className="mt-2 size-4 shrink-0 text-muted-foreground"
                    />
                    <div className="flex-1">
                      <EditableCell
                        key={`${item.id}-variant-${item.variantName ?? ""}`}
                        label={`nombre de la ${variantLabel}`}
                        kind="text"
                        value={item.variantName}
                        invalid={
                          !skipped &&
                          (item.errors ?? []).some(
                            (error) => error.path === "variantName",
                          )
                        }
                        disabled={disabled}
                        onSave={(value) =>
                          save(item, {
                            variantName:
                              typeof value === "string" ? value : null,
                          })
                        }
                      />
                    </div>
                  </div>
                </TableCell>
                <TableCell />
                <TableCell>{variantCell("price", "price")}</TableCell>
                <TableCell />
                <TableCell />
                <TableCell>{variantCell("stock", "stock")}</TableCell>
                <TableCell />
                <TableCell className="pr-4">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    className="w-full justify-start"
                    onClick={() =>
                      regroup(
                        () => ungroupImportItems(job.id, [item.id]),
                        "No se pudo separar la variante.",
                      )
                    }
                  >
                    <Unlink aria-hidden="true" />
                    Separar
                  </Button>
                </TableCell>
              </TableRow>
              {flagged ? <ProblemsRow problems={problems} /> : null}
            </Fragment>
          );
        })}
      </Fragment>
    );
  }

  const shownIds = shown.flatMap((unit) => unitItems(unit).map((i) => i.id));
  const shownChosen = shownIds.filter((id) => selected.has(id)).length;

  return (
    <div className="space-y-5">
      <MappingBanner job={job} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {units.length.toLocaleString("es-NI")} productos encontrados
          {counts.groups > 0 ? ` (${counts.groups} con variantes)` : ""} ·{" "}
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

      {selected.size > 0 || groupError ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-brand-line bg-white px-4 py-3 text-sm">
          {selected.size > 0 ? (
            <>
              <span className="text-brand-ink">
                {selected.size === 1
                  ? "1 elegido"
                  : `${selected.size} elegidos`}
              </span>
              <Button
                type="button"
                size="sm"
                disabled={busy || selected.size < 2}
                title={
                  selected.size < 2 ? "Elegí al menos dos productos" : undefined
                }
                onClick={() =>
                  regroup(
                    () => groupImportItems(job.id, [...selected]),
                    "No se pudieron agrupar.",
                  )
                }
              >
                <Layers aria-hidden="true" />
                Agrupar como variantes
              </Button>
              {selectedGrouped.length > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    regroup(
                      () =>
                        ungroupImportItems(
                          job.id,
                          selectedGrouped.map((item) => item.id),
                        ),
                      "No se pudieron separar.",
                    )
                  }
                >
                  <Unlink aria-hidden="true" />
                  Separar
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => setSelected(new Set())}
              >
                Quitar selección
              </Button>
            </>
          ) : null}
          {groupError ? (
            <p role="alert" className="text-destructive">
              {groupError}
            </p>
          ) : null}
        </div>
      ) : null}

      {job.items.length === 0 ? (
        <div className="rounded-3xl border border-brand-line bg-white px-6 py-10 text-center text-muted-foreground">
          No encontramos productos en este archivo.
        </div>
      ) : (
        <div className="rounded-3xl border border-brand-line bg-white shadow-[0_10px_30px_rgba(38,58,53,0.06)]">
          <Table className="min-w-[1260px]">
            <TableHeader>
              <TableRow>
                <TableHead className="w-10 pl-4">
                  <SelectBox
                    label="Elegir todos los de esta página"
                    checked={
                      shownIds.length > 0 && shownChosen === shownIds.length
                    }
                    indeterminate={
                      shownChosen > 0 && shownChosen < shownIds.length
                    }
                    disabled={busy || shownIds.length === 0}
                    onChange={(on) => toggle(shownIds, on)}
                  />
                </TableHead>
                <TableHead className="w-14">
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
              {shown.map((unit) =>
                unit.kind === "item"
                  ? renderItem(unit.item)
                  : renderGroup(unit.key, unit.items),
              )}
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
              {counts.ready > 0 && counts.variants > 0
                ? ` Incluyen ${counts.variants} variantes.`
                : ""}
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
