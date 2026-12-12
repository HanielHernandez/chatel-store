import { failureMessage } from "./process.js";
import { type ImportJobHandler, importJobMessageSchema } from "./queue.js";
import { failUnfinishedJob } from "./repository.js";

/**
 * One message of a Cloudflare queue batch: the parts the consumer uses.
 * Declared here so the API does not depend on the Workers types.
 */
export type QueueMessage = {
  readonly id: string;
  readonly body: unknown;
  /** 1 on the first delivery, 2 on the first retry, and so on. */
  readonly attempts: number;
  ack(): void;
  retry(options?: { delaySeconds?: number }): void;
};

/**
 * Runs the import handler for each message of a batch from the imports
 * queue. A handler asking for a retry gets one after its delay; a handler
 * that throws gets the queue's default retry, and after `max_retries` the
 * message moves to the dead letter queue. A message that is not an import
 * job is dropped: retrying it can never help.
 */
export async function consumeImportMessages(
  messages: readonly QueueMessage[],
  handler: ImportJobHandler,
): Promise<void> {
  for (const message of messages) {
    const parsed = importJobMessageSchema.safeParse(message.body);
    if (!parsed.success) {
      console.error(`Dropped malformed import message ${message.id}.`);
      message.ack();
      continue;
    }

    try {
      const result = await handler(parsed.data, {
        attempt: message.attempts,
      });
      if (result) {
        message.retry({
          delaySeconds: Math.max(1, Math.ceil(result.retryAfterMs / 1000)),
        });
      } else {
        message.ack();
      }
    } catch (error) {
      // Log the job, never the file contents.
      console.error(
        `Import job ${parsed.data.jobId} failed in the queue consumer:`,
        error instanceof Error ? error.message : "unknown error",
      );
      message.retry();
    }
  }
}

/**
 * Consumer of the dead letter queue: the queue gave up on these jobs, so
 * mark each failed (if still unfinished) and tell the owner to try again.
 * The owner can requeue a failed job from the import screen.
 */
export async function consumeDeadImportMessages(
  messages: readonly QueueMessage[],
): Promise<void> {
  for (const message of messages) {
    const parsed = importJobMessageSchema.safeParse(message.body);
    if (parsed.success) {
      const failed = await failUnfinishedJob(
        parsed.data.jobId,
        failureMessage(undefined),
      );
      if (failed) {
        console.error(
          `Import job ${parsed.data.jobId} reached the dead letter queue; marked failed.`,
        );
      }
    }
    message.ack();
  }
}
