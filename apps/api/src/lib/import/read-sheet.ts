import * as XLSX from "xlsx";
import { SheetImportError } from "./errors.js";

export const maxSheetRows = 5000;
export const maxSheetColumns = 100;

export type SheetRow = {
  /** The row's number as the spreadsheet shows it, starting at 1. */
  rowNumber: number;
  cells: unknown[];
};

export type ParsedSheet = {
  headers: string[];
  rows: SheetRow[];
};

function isBinaryWorkbook(bytes: Uint8Array): boolean {
  const zip = [0x50, 0x4b, 0x03, 0x04];
  const ole = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  const startsWith = (signature: number[]) =>
    signature.every((byte, index) => bytes[index] === byte);
  return startsWith(zip) || startsWith(ole);
}

/** CSV text: UTF-8 when valid, otherwise Windows-1252, which Excel uses for CSV on Windows. */
function decodeCsv(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(
      bytes,
    );
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function isEmptyCell(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    (typeof value === "string" && value.trim() === "")
  );
}

function headerText(value: unknown): string {
  return isEmptyCell(value) ? "" : String(value).trim();
}

/** Makes repeated headers unique ("Precio", "Precio (2)") so each names one column. */
function uniqueHeaders(headers: string[]): string[] {
  const seen = new Map<string, number>();
  return headers.map((header) => {
    if (!header) {
      return header;
    }
    const count = (seen.get(header) ?? 0) + 1;
    seen.set(header, count);
    return count === 1 ? header : `${header} (${count})`;
  });
}

function readWorkbook(bytes: Uint8Array): XLSX.WorkBook {
  try {
    return isBinaryWorkbook(bytes)
      ? XLSX.read(bytes, { type: "array", dense: true, cellFormula: false })
      : // raw: keep CSV values as text, so "$1,299.00" reaches the price
        // parser as written instead of SheetJS guessing a number.
        XLSX.read(decodeCsv(bytes), { type: "string", dense: true, raw: true });
  } catch (error) {
    throw new SheetImportError(
      "UNREADABLE_SHEET",
      "No pudimos leer la hoja de cálculo. Revisá que el archivo no esté dañado.",
      error,
    );
  }
}

/**
 * Reads the first sheet: the first non-empty row is the header row, and
 * every later row with at least one value is a data row.
 */
export function readSheet(bytes: Uint8Array): ParsedSheet {
  const workbook = readWorkbook(bytes);
  const name = workbook.SheetNames[0];
  const sheet = name ? workbook.Sheets[name] : undefined;
  if (!sheet?.["!ref"]) {
    throw new SheetImportError("EMPTY_SHEET", "La hoja de cálculo está vacía.");
  }

  const firstRow = XLSX.utils.decode_range(sheet["!ref"]).s.r;
  const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: true,
    defval: null,
    blankrows: true,
  });

  const filled = grid
    .map((cells, index) => ({ rowNumber: firstRow + index + 1, cells }))
    .filter((row) => row.cells.some((cell) => !isEmptyCell(cell)));

  const [headerRow, ...rows] = filled;
  if (!headerRow) {
    throw new SheetImportError("EMPTY_SHEET", "La hoja de cálculo está vacía.");
  }

  const headers = uniqueHeaders(headerRow.cells.map(headerText));
  while (headers.length > 0 && headers[headers.length - 1] === "") {
    headers.pop();
  }
  if (headers.length > maxSheetColumns) {
    throw new SheetImportError(
      "TOO_MANY_COLUMNS",
      `La hoja tiene ${headers.length} columnas. El máximo es ${maxSheetColumns}.`,
    );
  }
  if (rows.length > maxSheetRows) {
    throw new SheetImportError(
      "TOO_MANY_ROWS",
      `La hoja tiene ${rows.length.toLocaleString("es-NI")} filas con datos. Podés importar hasta ${maxSheetRows.toLocaleString("es-NI")} por archivo; dividila en varios archivos.`,
    );
  }

  return { headers, rows };
}
