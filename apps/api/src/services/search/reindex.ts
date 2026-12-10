import { pool } from "../../db/client.js";
import { reindexAllProducts } from "./sync.js";

// `pnpm search:reindex`: rebuilds the product search index from Postgres.
try {
  const total = await reindexAllProducts();
  console.log(`Reindexed ${total} product(s).`);
} catch (error) {
  console.error(
    "Reindex failed:",
    error instanceof Error ? error.message : "unknown error",
  );
  process.exitCode = 1;
} finally {
  await pool.end();
}
