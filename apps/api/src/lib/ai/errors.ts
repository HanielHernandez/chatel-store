import { APIConnectionError, APIError } from "@anthropic-ai/sdk";

export type AiErrorCode =
  | "NOT_CONFIGURED"
  | "IMAGE_TOO_LARGE"
  | "UNSUPPORTED_IMAGE"
  | "CONNECTION_FAILED"
  | "RATE_LIMITED"
  | "OVERLOADED"
  | "SERVER_ERROR"
  | "REQUEST_REJECTED"
  | "REFUSED"
  | "TRUNCATED"
  | "INVALID_OUTPUT"
  | "UNKNOWN";

/**
 * A failed AI call. `retryable` says whether the same request may succeed
 * later (rate limits, overload, server errors, lost connections); a queue
 * worker should retry those and mark the job failed otherwise. `status` is
 * the HTTP status, or null when there was no response.
 */
export class AiExtractionError extends Error {
  readonly code: AiErrorCode;
  readonly status: number | null;
  readonly retryable: boolean;

  constructor(options: {
    code: AiErrorCode;
    message: string;
    status?: number | null;
    retryable: boolean;
    cause?: unknown;
  }) {
    super(options.message, { cause: options.cause });
    this.name = "AiExtractionError";
    this.code = options.code;
    this.status = options.status ?? null;
    this.retryable = options.retryable;
  }
}

/** Turns anything the SDK throws into an AiExtractionError. */
export function toAiExtractionError(error: unknown): AiExtractionError {
  if (error instanceof AiExtractionError) {
    return error;
  }

  // Includes timeouts. The SDK has already retried these.
  if (error instanceof APIConnectionError) {
    return new AiExtractionError({
      code: "CONNECTION_FAILED",
      message: "Could not reach the Claude API.",
      retryable: true,
      cause: error,
    });
  }

  if (error instanceof APIError) {
    const status = typeof error.status === "number" ? error.status : null;
    // Overload can arrive as a 529 or, mid-stream, as an error event with
    // no status.
    if (error.type === "overloaded_error" || status === 529) {
      return new AiExtractionError({
        code: "OVERLOADED",
        message: "The Claude API is overloaded.",
        status,
        retryable: true,
        cause: error,
      });
    }
    if (status === 429) {
      return new AiExtractionError({
        code: "RATE_LIMITED",
        message: "The Claude API rate limit was reached.",
        status,
        retryable: true,
        cause: error,
      });
    }
    if (status === null || status >= 500) {
      return new AiExtractionError({
        code: "SERVER_ERROR",
        message: "The Claude API returned a server error.",
        status,
        retryable: true,
        cause: error,
      });
    }
    return new AiExtractionError({
      code: "REQUEST_REJECTED",
      message: `The Claude API rejected the request (${status}).`,
      status,
      retryable: false,
      cause: error,
    });
  }

  return new AiExtractionError({
    code: "UNKNOWN",
    message: "Product extraction failed.",
    retryable: false,
    cause: error,
  });
}
