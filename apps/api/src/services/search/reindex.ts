import { pool } from "../../db/client.js";
import { reindexAllProducts } from "./products.js";

// `pnpm search:reindex`: rebuilds every product search row.
try {
  const total = await reindexAllProducts();
  console.log(`Reindexed ${total} public product(s).`);
} catch (error) {
  console.error(
    "Reindex failed:",
    error instanceof Error ? error.message : "unknown error",
  );
  process.exitCode = 1;
} finally {
  await pool.end();
}
