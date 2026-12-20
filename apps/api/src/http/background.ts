import type { Context } from "hono";
import { keepDatabaseOpenUntil } from "../db/client.js";

/**
 * Runs `work` without making the response wait for it. On Cloudflare
 * Workers it goes to `ctx.waitUntil`, which keeps the invocation alive
 * until it settles; in Node (no execution context) the promise just runs.
 * Failures are swallowed here: `work` should log its own.
 */
export function runInBackground(c: Context, work: Promise<unknown>): void {
  const settled = work.catch(() => undefined);
  let executionCtx: { waitUntil(promise: Promise<unknown>): void } | undefined;
  try {
    // Hono throws when there is no execution context (Node, tests).
    executionCtx = c.executionCtx;
  } catch {
    executionCtx = undefined;
  }
  executionCtx?.waitUntil(settled);
}

/**
 * Like `runInBackground`, for work that still reads or writes the database
 * after the response: on Workers it also keeps this invocation's database
 * connection open until the work settles.
 */
export function runInBackgroundWithDatabase(
  c: Context,
  work: Promise<unknown>,
): void {
  const settled = work.catch(() => undefined);
  keepDatabaseOpenUntil(settled);
  runInBackground(c, settled);
}
