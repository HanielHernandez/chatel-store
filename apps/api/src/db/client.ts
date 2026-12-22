import { AsyncLocalStorage } from "node:async_hooks";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "../config/env.js";
import * as authSchema from "./schema/auth.js";
import * as catalogSchema from "./schema/catalog.js";
import * as featureSchema from "./schema/features.js";
import * as fileSchema from "./schema/files.js";
import * as importSchema from "./schema/imports.js";
import * as notificationSchema from "./schema/notifications.js";
import * as oauthSchema from "./schema/oauth.js";
import * as orderSchema from "./schema/orders.js";
import * as planSchema from "./schema/plans.js";
import * as reviewSchema from "./schema/reviews.js";
import * as searchSchema from "./schema/search.js";
import * as siteSchema from "./schema/site.js";
import * as statsSchema from "./schema/stats.js";
import * as whatsappSchema from "./schema/whatsapp.js";

const schema = {
  ...authSchema,
  ...catalogSchema,
  ...fileSchema,
  ...importSchema,
  ...orderSchema,
  ...planSchema,
  ...reviewSchema,
  ...searchSchema,
  ...siteSchema,
  ...statsSchema,
  ...notificationSchema,
  ...whatsappSchema,
  ...featureSchema,
  ...oauthSchema,
};

export type Database = NodePgDatabase<typeof schema> & { $client: Pool };

function connect(pool: Pool): Database {
  return drizzle({ client: pool, schema });
}

/** The process-wide pool, for the Node server, scripts and tests. */
let shared: { pool: Pool; db: Database } | null = null;

function sharedDatabase(): { pool: Pool; db: Database } {
  if (!shared) {
    const pool = new Pool({
      connectionString: env.DATABASE_URL,
      allowExitOnIdle: true,
    });
    shared = { pool, db: connect(pool) };
  }
  return shared;
}

/** A database opened by `withDatabase` for one Worker invocation. */
type Scope = {
  db: Database;
  /** Work that still uses the connection after the response is returned. */
  holds: Promise<unknown>[];
};

const scoped = new AsyncLocalStorage<Scope>();

/**
 * Forwards every property to `target()`, binding methods to it, so the
 * exported `db` and `pool` can switch connections per invocation.
 */
function forward<T extends object>(target: () => T): T {
  return new Proxy({} as T, {
    get(_proxy, property) {
      const current = target();
      const value = Reflect.get(current, property, current);
      return typeof value === "function" ? value.bind(current) : value;
    },
  });
}

/**
 * The database. In Node it is one shared pool. Inside `withDatabase` (a
 * Worker invocation) it is that invocation's own connection, because a
 * Worker can't reuse a connection across requests.
 */
export const db: Database = forward(() => currentDatabase());

/**
 * The connection `db` points at right now. A response stream that outlives
 * its request keeps this instead of `db`, and holds it open with
 * `keepDatabaseOpenUntil`.
 */
export function currentDatabase(): Database {
  return scoped.getStore()?.db ?? sharedDatabase().db;
}

/**
 * Keeps this invocation's connection open until `done` settles, for a
 * response that keeps reading after it is returned (a live stream). In
 * Node, where the pool is shared, it does nothing.
 */
export function keepDatabaseOpenUntil(done: Promise<unknown>): void {
  scoped.getStore()?.holds.push(done);
}

/** The shared pool, for scripts and tests that must close it. */
export const pool: Pool = forward(() => sharedDatabase().pool);

/**
 * Runs `work` with `db` connected to `connectionString`, then closes the
 * connection. For Cloudflare Workers, where the string comes from
 * Hyperdrive (or `DATABASE_URL` in local development).
 *
 * If `work` asked to keep the connection (`keepDatabaseOpenUntil`), it is
 * closed only once that settles, and `defer` (the Worker's `waitUntil`)
 * keeps the invocation alive until then.
 */
export async function withDatabase<T>(
  connectionString: string,
  work: () => Promise<T>,
  defer?: (pending: Promise<unknown>) => void,
): Promise<T> {
  // Hyperdrive pools connections itself; a few per invocation is enough.
  const invocationPool = new Pool({ connectionString, max: 5 });
  const scope: Scope = { db: connect(invocationPool), holds: [] };
  let result: T;
  try {
    result = await scoped.run(scope, work);
  } catch (error) {
    await Promise.allSettled(scope.holds);
    await invocationPool.end();
    throw error;
  }
  if (scope.holds.length === 0) {
    await invocationPool.end();
    return result;
  }
  const closing = Promise.allSettled(scope.holds).then(() =>
    invocationPool.end(),
  );
  defer?.(closing);
  return result;
}
