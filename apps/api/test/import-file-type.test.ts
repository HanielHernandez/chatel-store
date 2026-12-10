import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  detectImportFile,
  displayFilename,
  isHeifLike,
  storageFilename,
} from "../src/modules/imports/file-type.ts";

function bytes(...parts: (number[] | string)[]): Uint8Array {
  return new Uint8Array(
    parts.flatMap((part) =>
      typeof part === "string"
        ? [...part].map((char) => char.charCodeAt(0))
        : part,
    ),
  );
}

const jpeg = bytes([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
const png = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const gif = bytes("GIF89a", [1, 0]);
const webp = bytes("RIFF", [0, 0, 0, 0], "WEBPVP8 ");
const xlsx = bytes([0x50, 0x4b, 0x03, 0x04], "....xl/workbook.xml....");
const docx = bytes([0x50, 0x4b, 0x03, 0x04], "....word/document.xml....");
const xls = bytes([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0]);
const csv = bytes("nombre,precio\nCafé,180\n");

describe("detectImportFile", () => {
  it("recognizes each allowed type from its bytes", () => {
    const cases: [Uint8Array, string, string, string][] = [
      [jpeg, "foto.jpg", "image", "image/jpeg"],
      [jpeg, "foto.JPEG", "image", "image/jpeg"],
      [png, "lista.png", "image", "image/png"],
      [gif, "lista.gif", "image", "image/gif"],
      [webp, "lista.webp", "image", "image/webp"],
      [
        xlsx,
        "catalogo.xlsx",
        "sheet",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ],
      [xls, "catalogo.xls", "sheet", "application/vnd.ms-excel"],
      [csv, "catalogo.csv", "sheet", "text/csv"],
    ];
    for (const [content, name, kind, mime] of cases) {
      const detected = detectImportFile(content, name);
      assert.equal(detected?.kind, kind, name);
      assert.equal(detected?.mime, mime, name);
    }
  });

  it("reads an image by its bytes when its image extension is wrong", () => {
    const detected = detectImportFile(png, "foto.jpg");
    assert.equal(detected?.kind, "image");
    assert.equal(detected?.mime, "image/png");
    assert.equal(detectImportFile(webp, "foto.jpeg")?.mime, "image/webp");
  });

  it("recognizes HEIC and AVIF photos so they can be named in the error", () => {
    const heic = bytes([0, 0, 0, 0x18], "ftypheic", [0, 0, 0, 0]);
    const avif = bytes([0, 0, 0, 0x1c], "ftypavif", [0, 0, 0, 0]);
    assert.equal(isHeifLike(heic), true);
    assert.equal(isHeifLike(avif), true);
    assert.equal(isHeifLike(jpeg), false);
    assert.equal(detectImportFile(heic, "foto.jpg"), null);
  });

  it("rejects a file whose extension does not match its bytes", () => {
    assert.equal(detectImportFile(png, "lista.xlsx"), null);
    assert.equal(detectImportFile(csv, "lista.png"), null);
    assert.equal(detectImportFile(xls, "carta.doc"), null);
    assert.equal(detectImportFile(jpeg, "foto"), null);
  });

  it("rejects ZIP files that are not workbooks, binary files, and empty files", () => {
    assert.equal(detectImportFile(docx, "catalogo.xlsx"), null);
    assert.equal(
      detectImportFile(bytes([0x25, 0x50, 0x44, 0x46, 0]), "lista.csv"),
      null,
    );
    assert.equal(detectImportFile(new Uint8Array(), "lista.csv"), null);
  });
});

describe("file names", () => {
  it("makes a storage-safe name with the detected extension", () => {
    assert.equal(
      storageFilename("Catálogo de Precios (2026).XLSX", "xlsx"),
      "catalogo-de-precios-2026.xlsx",
    );
    assert.equal(storageFilename("../../etc/passwd", "csv"), "passwd.csv");
    assert.equal(
      storageFilename("C:\\Users\\Ana\\foto.png", "png"),
      "foto.png",
    );
    assert.equal(storageFilename("ñññ.jpg", "jpg"), "nnn.jpg");
    assert.equal(storageFilename("???.jpg", "jpg"), "archivo.jpg");
    assert.ok(storageFilename(`${"a".repeat(300)}.csv`, "csv").length <= 84);
  });

  it("keeps the display name readable but without paths or control characters", () => {
    assert.equal(
      displayFilename("C:\\fakepath\\Catálogo 2026.xlsx", "xlsx"),
      "Catálogo 2026.xlsx",
    );
    assert.equal(displayFilename("lista\u0000.csv", "csv"), "lista.csv");
    assert.equal(displayFilename("", "csv"), "archivo.csv");
  });
});
