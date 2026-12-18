import type { Currency } from "../../db/schema/catalog.js";
import type { AiEnv } from "../ai/client.js";
import {
  type ColumnMapping,
  type ColumnMappingClient,
  requestColumnMapping,
  sampleRowCount,
  sheetFields,
} from "./column-mapping.js";
import {
  cleanText,
  type FieldIssue,
  parseCurrency,
  parsePrice,
  parseStock,
} from "./normalize.js";
import { readSheet, type SheetRow } from "./read-sheet.js";

export type SheetProduct = {
  name: string | null;
  description: string | null;
  price: number | null;
  currency: Currency | null;
  sku: string | null;
  stock: number | null;
  category: string | null;
  /** The variant column's value ("500 g"), used to group rows; not a product field. */
  variant: string | null;
};

export type SheetProductRow = {
  /** The row's number in the spreadsheet, so the owner can find it. */
  rowNumber: number;
  data: SheetProduct;
  /** Values that could not be read as written. The import still needs validation. */
  issues: FieldIssue[];
};

export type SheetExtraction = {
  headers: string[];
  /** Which column each field was read from, for "we read 'Precio' as price". */
  mapping: ColumnMapping;
  rows: SheetProductRow[];
};

function emptyMapping(): ColumnMapping {
  return Object.fromEntries(
    sheetFields.map((field) => [field, null]),
  ) as ColumnMapping;
}

/** Applies the mapping to one row; nothing here calls the model. */
export function mapRow(
  row: SheetRow,
  headers: string[],
  mapping: ColumnMapping,
): SheetProductRow {
  const cell = (field: keyof ColumnMapping): unknown => {
    const header = mapping[field];
    if (header === null) {
      return null;
    }
    const index = headers.indexOf(header);
    return index === -1 ? null : row.cells[index];
  };

  const issues: FieldIssue[] = [];
  const price = parsePrice(cell("price"));
  if (price.issue) {
    issues.push({ field: "price", message: price.issue });
  }

  // A currency column wins over a currency written in the price.
  const currencyColumn = parseCurrency(cell("currency"));
  if (currencyColumn.issue) {
    issues.push({ field: "currency", message: currencyColumn.issue });
  }

  const stock = parseStock(cell("stock"));
  if (stock.issue) {
    issues.push({ field: "stock", message: stock.issue });
  }

  return {
    rowNumber: row.rowNumber,
    data: {
      name: cleanText(cell("name")),
      description: cleanText(cell("description")),
      price: price.amount,
      currency: currencyColumn.value ?? price.currency,
      sku: cleanText(cell("sku")),
      stock: stock.value,
      category: cleanText(cell("category")),
      variant: cleanText(cell("variant")),
    },
    issues,
  };
}

/**
 * Reads products from an xlsx, xls or csv file. Only the header row and the
 * first rows go to Claude, to learn which column is which; every row is
 * then read in code. Rows are returned unvalidated, for `checkImportItem`
 * and the owner's review. Throws SheetImportError for a file that can't be
 * imported and AiExtractionError when the mapping call fails.
 */
export async function extractProductsFromSheet(
  env: AiEnv,
  bytes: Uint8Array,
  options: { client?: ColumnMappingClient } = {},
): Promise<SheetExtraction> {
  const { headers, rows } = readSheet(bytes);

  if (rows.length === 0) {
    return { headers, mapping: emptyMapping(), rows: [] };
  }

  const mapping = await requestColumnMapping(
    env,
    headers,
    rows.slice(0, sampleRowCount).map((row) => row.cells),
    options,
  );

  return {
    headers: headers.filter((header) => header !== ""),
    mapping,
    rows: rows.map((row) => mapRow(row, headers, mapping)),
  };
}
