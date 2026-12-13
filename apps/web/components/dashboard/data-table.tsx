"use client";

import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

export type Column<T> = {
  id: string;
  header: string;
  /** Hides the header text visually, for columns of buttons. */
  hideHeader?: boolean;
  /** Shown in the header instead of the text, such as a select-all box. */
  headerContent?: ReactNode;
  cell: (row: T) => ReactNode;
  /** Applied to the header and every cell of the column. */
  className?: string;
  /** Makes the header a button that sorts by this column. */
  sort?: { direction: "asc" | "desc" | null; onToggle: () => void };
};

/**
 * The dashboard's table: a white card with a tinted header, loading rows
 * while there is no data, and a message when there are no rows. It scrolls
 * sideways on small screens.
 */
export function DataTable<T>({
  label,
  columns,
  rows,
  rowKey,
  rowClassName,
  loading,
  empty,
}: {
  /** What the table lists, for screen readers. */
  label: string;
  columns: Column<T>[];
  /** Null until the first page arrives. */
  rows: T[] | null;
  rowKey: (row: T) => string;
  /** Extra classes for a row, such as a selected one. */
  rowClassName?: (row: T) => string | undefined;
  loading?: boolean;
  empty: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-brand-line bg-white">
      <Table
        aria-label={label}
        aria-busy={loading}
        className={cn("transition-opacity", loading && rows && "opacity-60")}
      >
        <TableHeader className="bg-brand-cream">
          <TableRow className="hover:bg-transparent">
            {columns.map((column) => (
              <TableHead
                key={column.id}
                aria-sort={
                  column.sort
                    ? column.sort.direction === null
                      ? "none"
                      : column.sort.direction === "asc"
                        ? "ascending"
                        : "descending"
                    : undefined
                }
                className={cn(
                  "h-11 px-4 text-xs font-semibold text-brand-ink uppercase",
                  column.className,
                )}
              >
                {column.headerContent !== undefined ? (
                  column.headerContent
                ) : column.sort ? (
                  <button
                    type="button"
                    className="inline-flex min-h-8 items-center gap-1 uppercase"
                    onClick={column.sort.onToggle}
                  >
                    {column.header}
                    {column.sort.direction === "asc" ? (
                      <ArrowUp aria-hidden="true" className="size-3.5" />
                    ) : column.sort.direction === "desc" ? (
                      <ArrowDown aria-hidden="true" className="size-3.5" />
                    ) : null}
                  </button>
                ) : (
                  <span className={cn(column.hideHeader && "sr-only")}>
                    {column.header}
                  </span>
                )}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows === null && loading !== false
            ? [0, 1, 2, 3].map((index) => (
                <TableRow key={index}>
                  <TableCell colSpan={columns.length} className="px-4 py-3">
                    <Skeleton className="h-8 w-full" />
                  </TableCell>
                </TableRow>
              ))
            : null}
          {rows?.map((row) => (
            <TableRow key={rowKey(row)} className={rowClassName?.(row)}>
              {columns.map((column) => (
                <TableCell
                  key={column.id}
                  className={cn("px-4 py-3", column.className)}
                >
                  {column.cell(row)}
                </TableCell>
              ))}
            </TableRow>
          ))}
          {rows?.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={columns.length}
                className="h-28 px-4 text-center whitespace-normal text-muted-foreground"
              >
                {empty}
              </TableCell>
            </TableRow>
          ) : null}
        </TableBody>
      </Table>
    </div>
  );
}

/** The count and the previous and next buttons under a table. */
export function Pagination({
  page,
  pageSize,
  total,
  noun,
  disabled,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  noun: { one: string; many: string };
  disabled?: boolean;
  onPage: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <nav
      aria-label="Páginas"
      className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground"
    >
      <span className="tabular-nums">
        {total.toLocaleString("es-NI")} {total === 1 ? noun.one : noun.many} ·
        página {page} de {pages}
      </span>
      <span className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-10 rounded-full bg-white px-4"
          disabled={disabled || page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <ChevronLeft aria-hidden="true" />
          Anterior
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-10 rounded-full bg-white px-4"
          disabled={disabled || page >= pages}
          onClick={() => onPage(page + 1)}
        >
          Siguiente
          <ChevronRight aria-hidden="true" />
        </Button>
      </span>
    </nav>
  );
}
