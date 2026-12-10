import { z } from "zod";
import { importJobKinds } from "../../db/schema/imports.js";

export const importJobMessageSchema = z.object({
  jobId: z.uuid(),
  userId: z.string().min(1),
  kind: z.enum(importJobKinds),
  storageKey: z.string().min(1),
  mime: z.string().min(1),
});

export type ImportJobMessage = z.infer<typeof importJobMessageSchema>;

export type ImportJobContext = {
  /** 1 on the first delivery, 2 on the first retry, and so on. */
  attempt: number;
};

/** What the handler wants next: nothing (done, acked) or a later retry. */
export type ImportJobResult = { retryAfterMs: number } | undefined;

export type ImportJobHandler = (
  message: ImportJobMessage,
  context: ImportJobContext,
) => Promise<ImportJobResult | undefined>;

/**
 * Hands import jobs to whatever processes them. The `import_jobs` row is
 * the durable record: a message lost to a restart leaves the row queued or
 * processing, and `requeueUnfinishedImports` sends it again at startup.
 */
export type ImportQueue = {
  enqueue(message: ImportJobMessage): Promise<void>;
};

/**
 * Runs the handler in this process, after the current request. A handler
 * that returns `{ retryAfterMs }` gets the message again after that delay,
 * with the attempt number raised. With no handler registered, jobs stay
 * queued. Replace with a durable queue (pg-boss, a hosted queue) when
 * imports must run on separate workers.
 */
export function inProcessImportQueue(): ImportQueue & {
  setHandler(handler: ImportJobHandler | null): void;
} {
  let handler: ImportJobHandler | null = null;

  function deliver(message: ImportJobMessage, attempt: number) {
    const current = handler;
    if (!current) {
      return;
    }
    current(message, { attempt })
      .then((result) => {
        if (result) {
          // unref: a pending retry does not keep the process alive.
          setTimeout(
            () => deliver(message, attempt + 1),
            result.retryAfterMs,
          ).unref();
        }
      })
      .catch((error: unknown) => {
        // Log the job, never the file contents.
        console.error(
          `Import job ${message.jobId} failed in the queue handler:`,
          error instanceof Error ? error.message : "unknown error",
        );
      });
  }

  return {
    setHandler(next) {
      handler = next;
    },
    async enqueue(message) {
      const parsed = importJobMessageSchema.parse(message);
      setImmediate(() => deliver(parsed, 1));
    },
  };
}

export const importQueue = inProcessImportQueue();
