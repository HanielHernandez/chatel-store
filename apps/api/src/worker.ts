/**
 * Cloudflare Workers entry: the same Hono API as `src/index.ts`, plus the
 * import queue's consumer and a cron that requeues forgotten jobs.
 *
 * - fetch: the API. Import jobs go to the `IMPORT_QUEUE` binding instead
 *   of the in-process queue.
 * - queue: batches from `chatel-imports` run the import handler; batches
 *   from its dead letter queue mark their jobs failed.
 * - scheduled: every 10 minutes, sends stale jobs to the queue again;
 *   every day at 8:00 in Nicaragua, sends plan reminders and suspends the
 *   stores of owners whose plan ended (`subscriptionCron`), and forgets
 *   the visitor keys of past days (`pruneVisitorKeys`) and old
 *   import progress rows (`pruneNotifications`; other notifications are kept).
 *
 * Run it locally with `pnpm --filter api dev:worker` (wrangler simulates
 * the queues, R2 and the cron). The Node server (`pnpm dev`) keeps the
 * in-process queue. See "Import queue" in the README.
 */
import type { ExecutionContext } from "hono";
import { app } from "./app.js";
import { env as config } from "./config/env.js";
import { withDatabase } from "./db/client.js";
import {
  consumeDeadImportMessages,
  consumeImportMessages,
  type QueueMessage,
} from "./modules/imports/consumer.js";
import {
  createImportJobHandler,
  requeueStaleImports,
} from "./modules/imports/process.js";
import {
  cloudflareImportQueue,
  type ImportJobMessage,
  type QueueProducer,
  setImportQueue,
} from "./modules/imports/queue.js";
import { pruneNotifications } from "./modules/notifications/service.js";
import { pruneVisitorKeys } from "./modules/stats/service.js";
import { runSubscriptionChecks } from "./modules/subscriptions/service.js";
import {
  type R2BucketBinding,
  r2BindingStorage,
  setPrivateStorage,
} from "./services/file-storage/private.js";

/** The bindings declared in wrangler.jsonc. */
export type WorkerEnv = {
  IMPORT_QUEUE: QueueProducer<ImportJobMessage>;
  /** Private files (spreadsheets). Images still use the R2 S3 API. */
  IMPORTS_BUCKET?: R2BucketBinding;
  /** Postgres through Hyperdrive; without it, DATABASE_URL is used. */
  HYPERDRIVE?: { connectionString: string };
};

/** Must match the daily cron in wrangler.jsonc: 14:00 UTC, 8:00 Managua. */
const subscriptionCron = "0 14 * * *";

type MessageBatch = {
  readonly queue: string;
  readonly messages: readonly QueueMessage[];
};

const handleImportJob = createImportJobHandler({ env: config });

function connectionString(env: WorkerEnv): string {
  return env.HYPERDRIVE?.connectionString ?? config.DATABASE_URL;
}

/** Points the API's queue and private storage at this Worker's bindings. */
function applyBindings(env: WorkerEnv): void {
  setImportQueue(cloudflareImportQueue(env.IMPORT_QUEUE));
  if (env.IMPORTS_BUCKET) {
    setPrivateStorage(r2BindingStorage(env.IMPORTS_BUCKET));
  }
}

export default {
  async fetch(
    request: Request,
    env: WorkerEnv,
    ctx: ExecutionContext,
  ): Promise<Response> {
    applyBindings(env);
    return withDatabase(
      connectionString(env),
      async () => app.fetch(request, env, ctx),
      (pending) => ctx.waitUntil(pending),
    );
  },

  async queue(
    batch: MessageBatch,
    env: WorkerEnv,
    _ctx: ExecutionContext,
  ): Promise<void> {
    applyBindings(env);
    await withDatabase(connectionString(env), async () => {
      if (batch.queue.endsWith("-dlq")) {
        await consumeDeadImportMessages(batch.messages);
      } else {
        await consumeImportMessages(batch.messages, handleImportJob);
      }
    });
  },

  async scheduled(
    controller: { cron: string },
    env: WorkerEnv,
    ctx: ExecutionContext,
  ): Promise<void> {
    applyBindings(env);
    if (controller.cron === subscriptionCron) {
      ctx.waitUntil(
        withDatabase(connectionString(env), async () => {
          const result = await runSubscriptionChecks();
          console.log(
            `Subscription run: ${result.reminders} reminder(s), ${result.suspendedStores} store(s) of ${result.suspendedOwners} owner(s) suspended.`,
          );
          const pruned = await pruneVisitorKeys();
          console.log(`Forgot ${pruned} visitor key(s) of past days.`);
          const forgotten = await pruneNotifications();
          console.log(`Deleted ${forgotten} old import progress row(s).`);
        }),
      );
      return;
    }
    ctx.waitUntil(
      withDatabase(connectionString(env), async () => {
        const count = await requeueStaleImports(
          cloudflareImportQueue(env.IMPORT_QUEUE),
        );
        if (count > 0) {
          console.log(`Requeued ${count} stale import job(s).`);
        }
      }),
    );
  },
};
