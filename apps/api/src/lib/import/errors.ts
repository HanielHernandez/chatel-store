export type SheetImportErrorCode =
  | "UNREADABLE_SHEET"
  | "EMPTY_SHEET"
  | "TOO_MANY_ROWS"
  | "TOO_MANY_COLUMNS";

/**
 * A spreadsheet that cannot be imported as uploaded. Never retryable: the
 * same file fails the same way. The message is shown to the business owner.
 */
export class SheetImportError extends Error {
  readonly code: SheetImportErrorCode;
  readonly retryable = false;

  constructor(code: SheetImportErrorCode, message: string, cause?: unknown) {
    super(message, { cause });
    this.name = "SheetImportError";
    this.code = code;
  }
}
