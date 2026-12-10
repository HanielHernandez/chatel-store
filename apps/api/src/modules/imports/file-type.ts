import type { ImportJobKind } from "../../db/schema/imports.js";

export const maxImportBytes = 10 * 1024 * 1024;

export type DetectedImportFile = {
  kind: ImportJobKind;
  mime: string;
  extension: string;
};

type FileType = DetectedImportFile & {
  /** Extensions a file of this type may have, lowercase, without the dot. */
  extensions: readonly string[];
};

const types = {
  jpeg: {
    kind: "image",
    mime: "image/jpeg",
    extension: "jpg",
    extensions: ["jpg", "jpeg"],
  },
  png: {
    kind: "image",
    mime: "image/png",
    extension: "png",
    extensions: ["png"],
  },
  webp: {
    kind: "image",
    mime: "image/webp",
    extension: "webp",
    extensions: ["webp"],
  },
  gif: {
    kind: "image",
    mime: "image/gif",
    extension: "gif",
    extensions: ["gif"],
  },
  xlsx: {
    kind: "sheet",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    extension: "xlsx",
    extensions: ["xlsx"],
  },
  xls: {
    kind: "sheet",
    mime: "application/vnd.ms-excel",
    extension: "xls",
    extensions: ["xls"],
  },
  csv: {
    kind: "sheet",
    mime: "text/csv",
    extension: "csv",
    extensions: ["csv"],
  },
} as const satisfies Record<string, FileType>;

function startsWith(bytes: Uint8Array, signature: readonly number[], at = 0) {
  return (
    bytes.length >= at + signature.length &&
    signature.every((byte, index) => bytes[at + index] === byte)
  );
}

function ascii(text: string): number[] {
  return [...text].map((char) => char.charCodeAt(0));
}

function contains(bytes: Uint8Array, text: string): boolean {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).includes(
    text,
    0,
    "latin1",
  );
}

/** The file type the bytes show, before looking at the file name. */
function typeFromBytes(bytes: Uint8Array): FileType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
    return types.jpeg;
  }
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return types.png;
  }
  if (
    startsWith(bytes, ascii("GIF87a")) ||
    startsWith(bytes, ascii("GIF89a"))
  ) {
    return types.gif;
  }
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) {
    return types.webp;
  }
  // xlsx is a ZIP archive; require the workbook part so other ZIP files
  // (Word documents, archives) are not taken for spreadsheets.
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    return contains(bytes, "xl/workbook") ? types.xlsx : null;
  }
  // xls is an OLE2 compound file, which Word's .doc also uses; the file
  // name must say .xls.
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    return types.xls;
  }
  // CSV has no signature. Accept text only: no NUL bytes.
  if (bytes.length > 0 && !bytes.includes(0)) {
    return types.csv;
  }
  return null;
}

export function fileExtension(filename: string): string {
  const name = baseName(filename);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/** The last path segment of a client-supplied name, without control chars. */
export function baseName(filename: string): string {
  const segments = filename.split(/[/\\]/);
  const last = segments[segments.length - 1] ?? "";
  return [...last]
    .filter((char) => {
      const code = char.charCodeAt(0);
      return code > 0x1f && code !== 0x7f;
    })
    .join("")
    .trim();
}

/**
 * Detects an allowed import file from its bytes. The file name's extension
 * must match the detected type; the browser's MIME type is never used.
 */
export function detectImportFile(
  bytes: Uint8Array,
  filename: string,
): DetectedImportFile | null {
  const type = typeFromBytes(bytes);
  if (!type) {
    return null;
  }

  const extension = fileExtension(filename);
  // An image's bytes decide its type, so a PNG named .jpg (common with
  // screenshots and shared photos) is still read as a PNG. It must still
  // carry an image extension. Spreadsheets need a matching extension:
  // xls bytes are shared with Word's .doc.
  const allowed: readonly string[] =
    type.kind === "image" ? imageExtensions : type.extensions;
  if (!allowed.includes(extension)) {
    return null;
  }

  return { kind: type.kind, mime: type.mime, extension: type.extension };
}

const imageExtensions: readonly string[] = Object.values(types)
  .filter((type) => type.kind === "image")
  .flatMap((type) => type.extensions);

/**
 * True for HEIC/HEIF and AVIF photos (an ISO "ftyp" box), which we cannot
 * read, so the owner can be told to convert them.
 */
export function isHeifLike(bytes: Uint8Array): boolean {
  if (!startsWith(bytes, ascii("ftyp"), 4)) {
    return false;
  }
  const brand = String.fromCharCode(...bytes.slice(8, 12));
  return [
    "heic",
    "heix",
    "hevc",
    "heim",
    "heis",
    "mif1",
    "msf1",
    "avif",
    "avis",
  ].includes(brand);
}

/**
 * A storage-safe version of the uploaded name: ASCII letters, digits and
 * dashes, with the extension of the detected type.
 */
export function storageFilename(filename: string, extension: string): string {
  const name = baseName(filename);
  const dot = name.lastIndexOf(".");
  const stem = (dot > 0 ? name.slice(0, dot) : name)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");

  return `${stem || "archivo"}.${extension}`;
}

/** The name shown back to the owner, limited to the column's length. */
export function displayFilename(filename: string, extension: string): string {
  const name = baseName(filename).slice(0, 255);
  return name || `archivo.${extension}`;
}

/** The MIME type for a stored file, from the extension the upload gave it. */
export function mimeForStoredFile(storageKey: string): string {
  const extension = fileExtension(storageKey);
  const type = Object.values(types).find((candidate) =>
    (candidate.extensions as readonly string[]).includes(extension),
  );
  return type?.mime ?? "application/octet-stream";
}

export const maxImportImageBytes = 7 * 1024 * 1024;

/**
 * The image type a browser says it will upload, if we accept it and the
 * file name's extension agrees. The bytes are checked after the upload.
 */
export function declaredImageType(
  filename: string,
  contentType: string,
): { mime: string; extension: string } | null {
  const type = Object.values(types).find(
    (candidate) => candidate.kind === "image" && candidate.mime === contentType,
  );
  if (!type) {
    return null;
  }
  const extension = fileExtension(filename);
  return (type.extensions as readonly string[]).includes(extension)
    ? { mime: type.mime, extension: type.extension }
    : null;
}
