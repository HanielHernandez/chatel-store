import type { Context } from "hono";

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
