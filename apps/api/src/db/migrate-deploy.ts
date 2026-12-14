/**
 * Applies the pending Drizzle migrations before the API is deployed. It is
 * the first half of `pnpm run deploy` (production, branch main) and
 * `pnpm run deploy:staging` (staging, branch staging), the deploy commands
 * of the chatel-api and chatel-api-staging Workers Builds, so a failed
 * migration stops the deploy and the old Worker keeps running.
 *
 *   MIGRATION_DATABASE_URL=… tsx src/db/migrate-deploy.ts                    production
 *   MIGRATION_DATABASE_URL=… tsx src/db/migrate-deploy.ts --target staging   staging
 *   … --check                                                               list only
 *
 * The staging database is marked with
 *   COMMENT ON DATABASE chatelstore IS 'chatel-environment=staging'
 * and the script checks the mark before changing anything: a staging run
 * stops on a database without it, and a production run stops on one with
 * it. So a URL copied into the wrong build fails instead of migrating the
 * other environment's database.
 *
 * It reads MIGRATION_DATABASE_URL, never DATABASE_URL, so a build or a
 * laptop with a local .env can't migrate production by accident. The URL
 * must be Neon's direct host (no "-pooler"): the advisory lock and the
 * session settings need one real session.
 *
 * It records migrations in drizzle.__drizzle_migrations exactly as
 * `drizzle-kit migrate` does, so both keep working. Unlike Drizzle, which
 * only compares with the newest applied migration and silently skips an
 * older one that is missing, it stops when a migration was skipped.
 *
 * Safety:
 * - All pending migrations run in one transaction: all or none.
 * - A Postgres advisory lock makes two builds at once take turns.
 * - lock_timeout fails fast instead of queueing the site's queries behind
 *   an ALTER TABLE that waits for a lock; just retry the deploy.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readMigrationFiles } from "drizzle-orm/migrator";
import pg from "pg";

const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("./migrations", import.meta.url),
);
// Any constant works; it only has to be the same in every run.
const ADVISORY_LOCK_KEY = 7_412_031;
const LOCK_WAIT_MS = 120_000;

const checkOnly = process.argv.includes("--check");

type Target = "production" | "staging";
const STAGING_MARK = "chatel-environment=staging";

/** --target staging|production; production when not given. */
function targetFromArgs(): Target {
  const index = process.argv.indexOf("--target");
  if (index === -1) return "production";
  const value = process.argv[index + 1];
  if (value !== "production" && value !== "staging") {
    fail('--target debe ser "production" o "staging".');
  }
  return value;
}

const target = targetFromArgs();

function fail(message: string): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

function connectionUrl(): string {
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) {
    fail(
      "Falta MIGRATION_DATABASE_URL (cadena de conexión directa de Neon, sin -pooler). " +
        "En Cloudflare: Workers & Pages → chatel-api → Settings → Build → Variables and secrets.",
    );
  }
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    fail("MIGRATION_DATABASE_URL no es una URL válida.");
  }
  if (host.includes("-pooler")) {
    fail(
      `MIGRATION_DATABASE_URL usa el pooler (${host}). Usa el host directo, sin "-pooler".`,
    );
  }
  return url;
}

async function waitForLock(client: pg.Client): Promise<void> {
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    const { rows } = await client.query<{ locked: boolean }>(
      "select pg_try_advisory_lock($1) as locked",
      [ADVISORY_LOCK_KEY],
    );
    if (rows[0]?.locked) return;
    if (Date.now() > deadline) {
      fail(
        "Otra migración sigue corriendo después de 2 minutos. Reintenta el deploy.",
      );
    }
    console.log("Otra migración está corriendo; esperando…");
    await new Promise((resolve) => setTimeout(resolve, 5_000));
  }
}

async function main(): Promise<void> {
  // Workers Builds also builds other branches: only main may migrate
  // production, and only staging may migrate staging.
  const branch = process.env.WORKERS_CI_BRANCH;
  const allowedBranch = target === "production" ? "main" : "staging";
  if (branch && branch !== allowedBranch) {
    fail(
      `Rama ${branch}: las migraciones de ${target} solo corren desde ${allowedBranch}.`,
    );
  }

  const migrations = readMigrationFiles({
    migrationsFolder: MIGRATIONS_FOLDER,
  });
  for (let i = 1; i < migrations.length; i++) {
    const previous = migrations[i - 1];
    const current = migrations[i];
    if (previous && current && current.folderMillis <= previous.folderMillis) {
      fail(
        `meta/_journal.json no está en orden: la migración #${i} tiene un "when" menor o igual que la anterior.`,
      );
    }
  }

  const client = new pg.Client({
    connectionString: connectionUrl(),
    application_name: "chatel-migrate",
  });
  await client.connect();
  try {
    await checkEnvironmentMark(client);
    await client.query("set lock_timeout = '10s'");
    await client.query("set statement_timeout = '5min'");
    await waitForLock(client);

    await client.query("create schema if not exists drizzle");
    await client.query(`create table if not exists drizzle.__drizzle_migrations (
      id serial primary key,
      hash text not null,
      created_at bigint
    )`);
    const { rows } = await client.query<{ created_at: string }>(
      "select created_at from drizzle.__drizzle_migrations",
    );
    const applied = new Set(rows.map((row) => Number(row.created_at)));
    const newestApplied = Math.max(0, ...applied);

    const local = new Set(migrations.map((m) => m.folderMillis));
    const unknown = [...applied].filter((when) => !local.has(when));
    if (unknown.length > 0) {
      // The database is ahead of this code, e.g. a rollback to an older
      // commit. Fine as long as migrations stay backward compatible.
      console.warn(
        `⚠ La base tiene ${unknown.length} migración(es) que este código no conoce (created_at ${unknown.join(", ")}).`,
      );
    }

    const tags = journalTags();
    const skipped = migrations.filter(
      (m) => m.folderMillis <= newestApplied && !applied.has(m.folderMillis),
    );
    if (skipped.length > 0) {
      fail(
        `Migraciones con fecha anterior a la última aplicada, que Drizzle saltaría: ${skipped
          .map((m) => tags.get(m.folderMillis))
          .join(", ")}. ` +
          'Dales un "when" mayor que la última en meta/_journal.json (o regenera la migración) y vuelve a desplegar.',
      );
    }

    const pending = migrations.filter((m) => m.folderMillis > newestApplied);
    if (pending.length === 0) {
      console.log(`✔ Base al día (${applied.size} migraciones aplicadas).`);
      return;
    }
    console.log(
      `Migraciones pendientes: ${pending.map((m) => tags.get(m.folderMillis)).join(", ")}`,
    );
    if (checkOnly) return;

    await client.query("begin");
    try {
      for (const migration of pending) {
        const tag = tags.get(migration.folderMillis);
        const started = Date.now();
        for (const statement of migration.sql) {
          if (statement.trim()) await client.query(statement);
        }
        await client.query(
          "insert into drizzle.__drizzle_migrations (hash, created_at) values ($1, $2)",
          [migration.hash, migration.folderMillis],
        );
        console.log(`  ✔ ${tag} (${Date.now() - started} ms)`);
      }
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw error;
    }
    console.log(`✔ ${pending.length} migración(es) aplicada(s).`);
  } finally {
    await client.end();
  }
}

/** Stops unless the database's mark matches the target (see the top). */
async function checkEnvironmentMark(client: pg.Client): Promise<void> {
  const { rows } = await client.query<{ mark: string | null }>(
    `select shobj_description(
       (select oid from pg_database where datname = current_database()),
       'pg_database'
     ) as mark`,
  );
  const isStaging = rows[0]?.mark === STAGING_MARK;
  if (target === "staging" && !isStaging) {
    fail(
      "La base de MIGRATION_DATABASE_URL no está marcada como staging. No se migró nada: revisá que la URL sea la del branch staging de Neon.",
    );
  }
  if (target === "production" && isStaging) {
    fail(
      "La base de MIGRATION_DATABASE_URL es la de staging, pero el destino es producción. No se migró nada.",
    );
  }
  console.log(`Destino: ${target}.`);
}

/** Migration file names by their journal timestamp, for messages. */
function journalTags(): Map<number, string> {
  const journal = JSON.parse(
    readFileSync(`${MIGRATIONS_FOLDER}/meta/_journal.json`, "utf8"),
  ) as { entries: { when: number; tag: string }[] };
  return new Map(journal.entries.map((entry) => [entry.when, entry.tag]));
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  fail(
    `La migración falló: no se aplicó ningún cambio a la base y no se desplegó nada. ${message}`,
  );
});
