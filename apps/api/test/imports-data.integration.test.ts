import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { eq } from "drizzle-orm";

process.env.NODE_ENV = "test";

const { db, pool } = await import("../src/db/client.ts");
const { user } = await import("../src/db/schema/auth.ts");
const { categories, products, stores } = await import(
  "../src/db/schema/catalog.ts"
);
const { importItems, importJobs } = await import("../src/db/schema/imports.ts");

async function databaseReady(): Promise<boolean> {
  try {
    await pool.query('select 1 from "import_items" limit 1');
    return true;
  } catch {
    return false;
  }
}

const ready = await databaseReady();

/** Postgres error code from a rejected query, if there is one. */
async function failureCode(query: Promise<unknown>): Promise<string | null> {
  try {
    await query;
    return null;
  } catch (caught) {
    const cause = (caught as { cause?: { code?: string } }).cause;
    return cause?.code ?? (caught as { code?: string }).code ?? null;
  }
}

const checkViolation = "23514";
const uniqueViolation = "23505";

describe("import data layer", {
  skip: ready ? false : "import tables are not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const userId = `user-${stamp}`;
  const categoryId = randomUUID();
  const storeId = randomUUID();

  before(async () => {
    await db.insert(user).values({
      id: userId,
      name: "Import Test",
      email: `import-${stamp}@chatel.test`,
    });
    await db.insert(categories).values({
      id: categoryId,
      name: `Import test ${stamp}`,
    });
    await db.insert(stores).values({
      id: storeId,
      name: "Import Test Store",
      slug: `import-test-${stamp}`,
      email: `store-${stamp}@chatel.test`,
      categoryId,
      ownerUserId: userId,
    });
  });

  after(async () => {
    await db.delete(importJobs).where(eq(importJobs.storeId, storeId));
    await db.delete(products).where(eq(products.storeId, storeId));
    await db.delete(stores).where(eq(stores.id, storeId));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.delete(user).where(eq(user.id, userId));
  });

  function product(values: Partial<typeof products.$inferInsert> = {}) {
    return {
      id: randomUUID(),
      storeId,
      name: "Producto",
      ...values,
    };
  }

  function job(values: Partial<typeof importJobs.$inferInsert> = {}) {
    return {
      id: randomUUID(),
      userId,
      storeId,
      kind: "sheet" as const,
      storageKey: `imports/${storeId}/${randomUUID()}.csv`,
      originalFilename: "catalogo.csv",
      ...values,
    };
  }

  it("enforces product price, currency, and status rules", async () => {
    await db.insert(products).values(product());
    await db
      .insert(products)
      .values(product({ price: 180, currency: "NIO", status: "ACTIVE" }));

    assert.equal(
      await failureCode(
        db.insert(products).values(product({ price: -1, currency: "NIO" })),
      ),
      checkViolation,
    );
    assert.equal(
      await failureCode(db.insert(products).values(product({ price: 10 }))),
      checkViolation,
      "a price needs a currency",
    );
    assert.equal(
      await failureCode(
        db.insert(products).values(product({ status: "ACTIVE" })),
      ),
      checkViolation,
      "an active product needs a price",
    );
    assert.equal(
      await failureCode(
        pool.query(
          `insert into product (id, store_id, name, price, currency) values ($1, $2, 'X', 1, 'MXN')`,
          [randomUUID(), storeId],
        ),
      ),
      checkViolation,
    );
  });

  it("keeps SKUs unique per store, ignoring case and deleted products", async () => {
    await db.insert(products).values(product({ sku: "CAF-500" }));
    assert.equal(
      await failureCode(
        db.insert(products).values(product({ sku: "caf-500" })),
      ),
      uniqueViolation,
    );

    await db
      .update(products)
      .set({ deletedAt: new Date() })
      .where(eq(products.sku, "CAF-500"));
    await db.insert(products).values(product({ sku: "caf-500" }));
  });

  it("creates a queued job and rejects unknown kinds and statuses", async () => {
    const [created] = await db.insert(importJobs).values(job()).returning();
    assert.equal(created?.status, "queued");
    assert.equal(created?.totalItems, 0);

    assert.equal(
      await failureCode(
        pool.query(
          `insert into import_jobs (id, user_id, store_id, kind, storage_key, original_filename)
           values ($1, $2, $3, 'pdf', 'k', 'f')`,
          [randomUUID(), userId, storeId],
        ),
      ),
      checkViolation,
    );
    assert.equal(
      await failureCode(
        pool.query(`update import_jobs set status = 'done' where id = $1`, [
          created?.id,
        ]),
      ),
      checkViolation,
    );
  });

  it("stores items, clears a deleted match, and deletes items with their job", async () => {
    const [matched] = await db
      .insert(products)
      .values(product({ sku: "MATCH-1" }))
      .returning();
    const [created] = await db.insert(importJobs).values(job()).returning();
    assert.ok(matched && created);

    const itemId = randomUUID();
    await db.insert(importItems).values({
      id: itemId,
      jobId: created.id,
      data: { name: "Café", price: 180, currency: "NIO", sku: "MATCH-1" },
      valid: true,
      action: "update",
      matchedProductId: matched.id,
    });
    await db.insert(importItems).values({
      id: randomUUID(),
      jobId: created.id,
      data: { name: "", price: "?" },
      errors: [{ path: "name", message: "Too small" }],
    });

    assert.equal(
      await failureCode(
        pool.query(
          `insert into import_items (id, job_id, data, action) values ($1, $2, '{}', 'merge')`,
          [randomUUID(), created.id],
        ),
      ),
      checkViolation,
    );

    await db.delete(products).where(eq(products.id, matched.id));
    const [item] = await db
      .select()
      .from(importItems)
      .where(eq(importItems.id, itemId));
    assert.equal(item?.matchedProductId, null);

    await db.delete(importJobs).where(eq(importJobs.id, created.id));
    const left = await db
      .select()
      .from(importItems)
      .where(eq(importItems.jobId, created.id));
    assert.equal(left.length, 0);
  });
});
