import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { APIError } from "@anthropic-ai/sdk";
import type {
  Message,
  MessageCreateParamsNonStreaming,
} from "@anthropic-ai/sdk/resources/messages/messages";
import * as XLSX from "xlsx";
import { AiExtractionError } from "../src/lib/ai/errors.ts";
import type {
  ColumnMapping,
  ColumnMappingClient,
} from "../src/lib/import/column-mapping.ts";
import { SheetImportError } from "../src/lib/import/errors.ts";
import { extractProductsFromSheet } from "../src/lib/import/extract-products-from-sheet.ts";
import {
  parseCurrency,
  parseNumber,
  parsePrice,
  parseStock,
} from "../src/lib/import/normalize.ts";

const env = { ANTHROPIC_API_KEY: "test-key" };

function fixture(name: string): Uint8Array {
  return new Uint8Array(
    readFileSync(new URL(`./fixtures/sheets/${name}`, import.meta.url)),
  );
}

function mapping(values: Partial<ColumnMapping>): ColumnMapping {
  return {
    name: null,
    description: null,
    price: null,
    currency: null,
    sku: null,
    stock: null,
    category: null,
    variant: null,
    ...values,
  };
}

/** A fake SDK client whose model answers with the given tool input. */
function fakeClient(answer: Record<string, unknown> | Message | Error) {
  const calls: MessageCreateParamsNonStreaming[] = [];
  const client: ColumnMappingClient = {
    messages: {
      async create(params) {
        calls.push(params);
        if (answer instanceof Error) {
          throw answer;
        }
        if ("type" in answer && answer.type === "message") {
          return answer as Message;
        }
        return {
          id: "msg_test",
          type: "message",
          role: "assistant",
          model: "claude-haiku-5-5",
          content: [
            {
              type: "tool_use",
              id: "toolu_test",
              name: "column_mapping",
              input: answer,
            },
          ],
          stop_reason: "tool_use",
          stop_sequence: null,
        } as unknown as Message;
      },
    },
  };
  return { client, calls };
}

function csv(lines: string[]): Uint8Array {
  return new TextEncoder().encode(`${lines.join("\n")}\n`);
}

function workbook(rows: unknown[][], bookType: XLSX.BookType): Uint8Array {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Hoja1");
  return new Uint8Array(XLSX.write(book, { type: "array", bookType }));
}

async function rejection<T extends Error>(
  promise: Promise<unknown>,
  type: new (...args: never[]) => T,
): Promise<T> {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof type, String(error));
    return error;
  }
  assert.fail(`expected ${type.name}`);
}

const spanishMapping = mapping({
  sku: "Código",
  name: "Producto",
  description: "Descripción",
  price: "Precio",
  currency: "Moneda",
  stock: "Existencia",
});

describe("extractProductsFromSheet: Spanish headers", () => {
  it("asks Haiku for a forced column_mapping call with only the headers and five rows", async () => {
    const { client, calls } = fakeClient(spanishMapping);
    await extractProductsFromSheet(env, fixture("spanish-headers.csv"), {
      client,
    });

    assert.equal(calls.length, 1);
    const params = calls[0];
    assert.ok(params);
    assert.equal(params.model, "claude-haiku-5-5");
    assert.deepEqual(params.tool_choice, {
      type: "tool",
      name: "column_mapping",
    });
    const [tool] = params.tools ?? [];
    assert.ok(tool && "input_schema" in tool);
    assert.equal(tool.name, "column_mapping");
    assert.equal(tool.strict, true);
    const price = tool.input_schema.properties?.price as
      | { anyOf: unknown; description: string }
      | undefined;
    assert.ok(price);
    assert.match(price.description, /selling price/);
    assert.deepEqual(price.anyOf, [
      {
        type: "string",
        enum: [
          "Código",
          "Producto",
          "Descripción",
          "Precio",
          "Moneda",
          "Existencia",
        ],
      },
      { type: "null" },
    ]);
    assert.deepEqual(tool.input_schema.required, [
      "name",
      "description",
      "price",
      "currency",
      "sku",
      "stock",
      "category",
      "variant",
    ]);

    const sent = JSON.stringify(params.messages);
    assert.ok(sent.includes("Rosquillas"), "fifth data row is sent");
    assert.ok(!sent.includes("SEXTA-FILA"), "sixth data row is not sent");
  });

  it("applies the mapping to every row, skipping empty rows", async () => {
    const { client } = fakeClient(spanishMapping);
    const result = await extractProductsFromSheet(
      env,
      fixture("spanish-headers.csv"),
      { client },
    );

    assert.deepEqual(result.mapping, spanishMapping);
    assert.equal(result.rows.length, 6);
    assert.deepEqual(result.rows[0], {
      rowNumber: 2,
      data: {
        name: "Café molido 400 g",
        description: "Tueste medio",
        price: 180,
        currency: "NIO",
        sku: "CAF-400",
        stock: 25,
        category: null,
        variant: null,
      },
      issues: [],
    });
    assert.equal(result.rows[1]?.data.currency, "NIO", "córdobas");
    assert.equal(result.rows[1]?.data.description, null);
    // Row 4 of the file is empty, so the next product is row 5.
    assert.equal(result.rows[2]?.rowNumber, 5);
    assert.equal(result.rows[2]?.data.price, 5.5);
    assert.equal(result.rows[2]?.data.currency, "USD");
    assert.equal(result.rows[3]?.data.currency, "NIO", "C$");
    assert.equal(result.rows[5]?.data.sku, "SEXTA-FILA");
  });

  it("reads a semicolon CSV saved by Excel in Windows-1252", async () => {
    const text =
      "Código;Descripción;Precio\r\nA-1;Jabón de leche;C$ 1.250,50\r\n";
    const bytes = new Uint8Array(Buffer.from(text, "latin1"));
    const { client, calls } = fakeClient(
      mapping({ sku: "Código", name: "Descripción", price: "Precio" }),
    );
    const result = await extractProductsFromSheet(env, bytes, { client });

    assert.ok(JSON.stringify(calls[0]?.messages).includes("Jabón de leche"));
    assert.deepEqual(result.rows[0]?.data, {
      name: "Jabón de leche",
      description: null,
      price: 1250.5,
      currency: "NIO",
      sku: "A-1",
      stock: null,
      category: null,
      variant: null,
    });
  });
});

describe("extractProductsFromSheet: categories", () => {
  it("reads a category column as written, trimmed, and null when empty", async () => {
    const { client } = fakeClient(
      mapping({ name: "Producto", price: "Precio", category: "Sección" }),
    );
    const result = await extractProductsFromSheet(
      env,
      csv([
        "Producto,Precio,Sección",
        "Coca-Cola 600 ml,C$ 35,  Bebidas ",
        "Tres leches,C$ 90,",
      ]),
      { client },
    );
    assert.equal(result.mapping.category, "Sección");
    assert.deepEqual(
      result.rows.map((row) => row.data.category),
      ["Bebidas", null],
    );
  });

  it("describes the category field to the model", async () => {
    const { client, calls } = fakeClient(mapping({ name: "Producto" }));
    await extractProductsFromSheet(
      env,
      csv(["Producto,Categoría", "Pan,Panadería"]),
      { client },
    );
    const [tool] = calls[0]?.tools ?? [];
    assert.ok(tool && "input_schema" in tool);
    const category = tool.input_schema.properties?.category as
      | { description: string }
      | undefined;
    assert.match(category?.description ?? "", /category or section/);
  });
});

describe("extractProductsFromSheet: messy prices", () => {
  it("normalizes prices, currencies, and stock in every row", async () => {
    const { client } = fakeClient(
      mapping({ name: "Name", price: "Price", stock: "Stock" }),
    );
    const { rows } = await extractProductsFromSheet(
      env,
      fixture("messy-prices.csv"),
      { client },
    );

    const summary = rows.map((row) => [
      row.data.name,
      row.data.price,
      row.data.currency,
      row.data.stock,
      row.issues.map((issue) => issue.field),
    ]);
    assert.deepEqual(summary, [
      ["Coffee", 1299, null, 12, []],
      ["Tea", 1299.5, null, null, ["stock"]],
      ["Cocoa", 450, null, null, ["price", "stock"]],
      ["Juice", 85, "NIO", 1200, []],
      ["Water", 12.5, "USD", null, []],
      ["Soda", null, null, 7, ["price"]],
      ["Milk", null, null, 5, []],
      ["Rice", 1.5, null, 0, []],
    ]);
    assert.match(rows[2]?.issues[0]?.message ?? "", /MXN no se admite/);
  });

  it("keeps numeric cells from xlsx and xls files as numbers", async () => {
    const rows = [
      ["Producto", "Precio", "Cantidad"],
      ["Arroz 5 lb", 1299.5, 12],
      ["Frijoles", 85, 3.7],
    ];
    for (const bookType of ["xlsx", "biff8"] as const) {
      const { client } = fakeClient(
        mapping({ name: "Producto", price: "Precio", stock: "Cantidad" }),
      );
      const result = await extractProductsFromSheet(
        env,
        workbook(rows, bookType),
        { client },
      );
      assert.deepEqual(
        result.rows.map((row) => [
          row.data.name,
          row.data.price,
          row.data.stock,
        ]),
        [
          ["Arroz 5 lb", 1299.5, 12],
          ["Frijoles", 85, 3],
        ],
        bookType,
      );
    }
  });
});

describe("extractProductsFromSheet: missing columns", () => {
  it("returns null for fields no column holds", async () => {
    const { client } = fakeClient(mapping({ name: "Nombre" }));
    const result = await extractProductsFromSheet(
      env,
      fixture("missing-columns.csv"),
      { client },
    );

    assert.deepEqual(result.headers, ["Nombre", "Notas"]);
    assert.deepEqual(result.mapping, mapping({ name: "Nombre" }));
    assert.deepEqual(
      result.rows.map((row) => row.data),
      [
        {
          name: "Jabón artesanal",
          description: null,
          price: null,
          currency: null,
          sku: null,
          stock: null,
          category: null,
          variant: null,
        },
        {
          name: "Vela aromática",
          description: null,
          price: null,
          currency: null,
          sku: null,
          stock: null,
          category: null,
          variant: null,
        },
      ],
    );
  });

  it("rejects a mapping that names a header the sheet does not have", async () => {
    const { client } = fakeClient(mapping({ name: "Nombre", price: "Precio" }));
    const error = await rejection(
      extractProductsFromSheet(env, fixture("missing-columns.csv"), { client }),
      AiExtractionError,
    );
    assert.equal(error.code, "INVALID_OUTPUT");
    assert.equal(error.retryable, false);
  });

  it("lets one column fill only one field", async () => {
    const { client } = fakeClient(
      mapping({ name: "Nombre", description: "Nombre" }),
    );
    const result = await extractProductsFromSheet(
      env,
      fixture("missing-columns.csv"),
      { client },
    );
    assert.equal(result.mapping.name, "Nombre");
    assert.equal(result.mapping.description, null);
  });
});

describe("extractProductsFromSheet: limits and failures", () => {
  it("allows 5,000 rows and rejects 5,001 without calling Claude", async () => {
    const header = "Producto,Precio";
    const rows = (count: number) =>
      Array.from({ length: count }, (_, index) => `Item ${index},${index}`);

    const ok = fakeClient(mapping({ name: "Producto", price: "Precio" }));
    // Empty rows don't count toward the limit.
    const result = await extractProductsFromSheet(
      env,
      csv([header, ...rows(5000), ",", ""]),
      { client: ok.client },
    );
    assert.equal(result.rows.length, 5000);

    const over = fakeClient(mapping({}));
    const error = await rejection(
      extractProductsFromSheet(env, csv([header, ...rows(5001)]), {
        client: over.client,
      }),
      SheetImportError,
    );
    assert.equal(error.code, "TOO_MANY_ROWS");
    assert.equal(error.retryable, false);
    assert.match(error.message, /5\.000|5,000/);
    assert.equal(over.calls.length, 0);
  });

  it("rejects an empty file and returns no rows for a header-only file", async () => {
    const empty = fakeClient(mapping({}));
    const error = await rejection(
      extractProductsFromSheet(env, csv(["", " , ,"]), {
        client: empty.client,
      }),
      SheetImportError,
    );
    assert.equal(error.code, "EMPTY_SHEET");

    const headerOnly = fakeClient(mapping({}));
    const result = await extractProductsFromSheet(
      env,
      csv(["Producto,Precio"]),
      { client: headerOnly.client },
    );
    assert.deepEqual(result.rows, []);
    assert.equal(headerOnly.calls.length, 0);
  });

  it("reports refusals and wraps API errors with retryable", async () => {
    const refusal = fakeClient({
      id: "msg_test",
      type: "message",
      role: "assistant",
      model: "claude-haiku-5-5",
      content: [],
      stop_reason: "refusal",
      stop_sequence: null,
    } as unknown as Message);
    const refused = await rejection(
      extractProductsFromSheet(env, fixture("missing-columns.csv"), {
        client: refusal.client,
      }),
      AiExtractionError,
    );
    assert.equal(refused.code, "REFUSED");

    const overloaded = fakeClient(
      APIError.generate(
        529,
        { type: "error", error: { type: "overloaded_error", message: "busy" } },
        undefined,
        new Headers(),
      ),
    );
    const error = await rejection(
      extractProductsFromSheet(env, fixture("missing-columns.csv"), {
        client: overloaded.client,
      }),
      AiExtractionError,
    );
    assert.equal(error.retryable, true);
    assert.equal(error.status, 529);
  });
});

describe("normalizers", () => {
  it("reads numbers in either decimal convention", () => {
    const cases: [string, number | null][] = [
      ["$1,299.00", 1299],
      ["1.299,50", 1299.5],
      ["MXN 450", 450],
      ["C$ 85", 85],
      ["US$ 12.50", 12.5],
      ["12,5", 12.5],
      ["1.299", 1299],
      ["0.500", 0.5],
      ["12.345.678", 12345678],
      ["1,234,567.89", 1234567.89],
      ["-15", -15],
      ["Consultar", null],
      ["", null],
    ];
    for (const [text, expected] of cases) {
      assert.equal(parseNumber(text), expected, text);
    }
  });

  it("takes the currency only when the text names it", () => {
    assert.equal(parsePrice("$450").currency, null);
    assert.equal(parsePrice("450 IVA incluido").issue, null);
    assert.equal(parsePrice("450 dólares").currency, "USD");
    assert.equal(parsePrice("450 córdobas").currency, "NIO");
    assert.equal(parsePrice(99.95).amount, 99.95);
    assert.equal(parseCurrency("usd").value, "USD");
    assert.equal(parseCurrency("Córdobas").value, "NIO");
    assert.match(parseCurrency("pesos").issue ?? "", /No reconocimos/);
    assert.match(parseCurrency("EUR").issue ?? "", /EUR no se admite/);
  });

  it("coerces stock to a whole, nonnegative number", () => {
    assert.equal(parseStock("12.0").value, 12);
    assert.equal(parseStock(7.9).value, 7);
    assert.equal(parseStock("1,200").value, 1200);
    assert.equal(parseStock(" ").value, null);
    assert.ok(parseStock("-3").issue);
    assert.ok(parseStock("muchos").issue);
  });
});
