import { AsyncLocalStorage } from "node:async_hooks";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "../config/env.js";
import * as authSchema from "./schema/auth.js";
import * as catalogSchema from "./schema/catalog.js";
import * as fileSchema from "./schema/files.js";
import * as importSchema from "./schema/imports.js";
import * as orderSchema from "./schema/orders.js";
import * as planSchema from "./schema/plans.js";
import * as reviewSchema from "./schema/reviews.js";
import * as searchSchema from "./schema/search.js";
import * as siteSchema from "./schema/site.js";
import * as statsSchema from "./schema/stats.js";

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
const scoped = new AsyncLocalStorage<Database>();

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
export const db: Database = forward(
  () => scoped.getStore() ?? sharedDatabase().db,
);

/** The shared pool, for scripts and tests that must close it. */
export const pool: Pool = forward(() => sharedDatabase().pool);

/**
 * Runs `work` with `db` connected to `connectionString`, then closes the
 * connection. For Cloudflare Workers, where the string comes from
 * Hyperdrive (or `DATABASE_URL` in local development).
 */
export async function withDatabase<T>(
  connectionString: string,
  work: () => Promise<T>,
): Promise<T> {
  // Hyperdrive pools connections itself; a few per invocation is enough.
  const invocationPool = new Pool({ connectionString, max: 5 });
  try {
    return await scoped.run(connect(invocationPool), work);
  } finally {
    await invocationPool.end();
  }
}
