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
 * Runs the handler in this process, after the current request. Used by the
 * Node server (`pnpm dev`, `pnpm start`) and by tests. A handler
 * that returns `{ retryAfterMs }` gets the message again after that delay,
 * with the attempt number raised. With no handler registered, jobs stay
 * queued. On Cloudflare, `cloudflareImportQueue` replaces it.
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

/**
 * The producer side of a Cloudflare queue binding (`env.IMPORT_QUEUE`).
 * Only `send` is used; declared here so the API does not depend on the
 * Workers types.
 */
export type QueueProducer<Body> = {
  send(body: Body, options?: { delaySeconds?: number }): Promise<unknown>;
};

/**
 * Sends jobs to a Cloudflare queue. Its consumer, in `worker.ts`, runs the
 * same handler as the in-process queue.
 */
export function cloudflareImportQueue(
  binding: QueueProducer<ImportJobMessage>,
): ImportQueue {
  return {
    async enqueue(message) {
      await binding.send(importJobMessageSchema.parse(message));
    },
  };
}

const inProcess = inProcessImportQueue();
let active: ImportQueue = inProcess;

/**
 * The queue the API sends import jobs to. In-process by default; the
 * Worker entry switches it to Cloudflare Queues with `setImportQueue`.
 */
export const importQueue: ImportQueue & {
  setHandler(handler: ImportJobHandler | null): void;
} = {
  setHandler: inProcess.setHandler,
  enqueue: (message) => active.enqueue(message),
};

/** Sends jobs to `queue` from now on; null goes back to in-process. */
export function setImportQueue(queue: ImportQueue | null): void {
  active = queue ?? inProcess;
}
