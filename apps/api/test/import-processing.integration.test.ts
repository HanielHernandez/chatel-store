import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import type { Message } from "@anthropic-ai/sdk/resources/messages/messages";
import { asc, eq, inArray } from "drizzle-orm";

process.env.NODE_ENV = "test";

const { auth } = await import("../src/auth/auth.ts");
const { ROLES } = await import("../src/auth/roles.ts");
const { db, pool } = await import("../src/db/client.ts");
const { user } = await import("../src/db/schema/auth.ts");
const { categories, productCategories, products, stores } = await import(
  "../src/db/schema/catalog.ts"
);
const { importItems, importJobs } = await import("../src/db/schema/imports.ts");
const { AiExtractionError } = await import("../src/lib/ai/errors.ts");
const { SheetImportError } = await import("../src/lib/import/errors.ts");
const { extractProductsFromSheet } = await import(
  "../src/lib/import/extract-products-from-sheet.ts"
);
const {
  createImportJobHandler,
  maxImportAttempts,
  requeueUnfinishedImports,
  retryDelayMs,
} = await import("../src/modules/imports/process.ts");
const {
  cloudflareImportQueue,
  importQueue,
  inProcessImportQueue,
  setImportQueue,
} = await import("../src/modules/imports/queue.ts");
const { consumeDeadImportMessages, consumeImportMessages } = await import(
  "../src/modules/imports/consumer.ts"
);
const { requeueStaleImports } = await import(
  "../src/modules/imports/process.ts"
);

type ImportJobMessage =
  import("../src/modules/imports/queue.ts").ImportJobMessage;
type ColumnMapping =
  import("../src/lib/import/column-mapping.ts").ColumnMapping;

const env = { ANTHROPIC_API_KEY: "test-key" };
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);

async function databaseReady(): Promise<boolean> {
  try {
    await pool.query('select position, source_row from "import_items" limit 1');
    return true;
  } catch {
    return false;
  }
}

const ready = await databaseReady();

/** A column-mapping client that always answers with the same mapping. */
function mappingClient(mapping: ColumnMapping) {
  return {
    messages: {
      async create() {
        return {
          type: "message",
          role: "assistant",
          content: [
            {
              type: "tool_use",
              id: "toolu_test",
              name: "column_mapping",
              input: mapping,
            },
          ],
          stop_reason: "tool_use",
        } as unknown as Message;
      },
    },
  };
}

/** In-memory storage holding the files the test jobs point at. */
const files = new Map<string, Uint8Array>();
const storage = {
  async get(key: string) {
    const bytes = files.get(key);
    if (!bytes) {
      throw new Error("missing file");
    }
    return bytes;
  },
};

describe("import job processing", {
  skip: ready ? false : "import tables are not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const categoryId = randomUUID();
  const storeId = randomUUID();
  const otherStoreId = randomUUID();
  let userId = "";
  const ids = {
    coffee: randomUUID(),
    bread: randomUUID(),
    cupA: randomUUID(),
    cupB: randomUUID(),
    deleted: randomUUID(),
    foreign: randomUUID(),
  };

  async function createJob(
    kind: "image" | "sheet",
    bytes: Uint8Array,
    status: "queued" | "processing" | "review" = "queued",
  ): Promise<ImportJobMessage> {
    const id = randomUUID();
    const extension = kind === "image" ? "png" : "csv";
    const storageKey = `imports/${userId}/${id}/archivo.${extension}`;
    files.set(storageKey, bytes);
    await db.insert(importJobs).values({
      id,
      userId,
      storeId,
      kind,
      storageKey,
      originalFilename: `archivo.${extension}`,
      status,
    });
    return {
      jobId: id,
      userId,
      kind,
      storageKey,
      mime: kind === "image" ? "image/png" : "text/csv",
    };
  }

  async function jobRow(id: string) {
    const [row] = await db
      .select()
      .from(importJobs)
      .where(eq(importJobs.id, id));
    assert.ok(row);
    return row;
  }

  async function itemsOf(jobId: string) {
    return db
      .select()
      .from(importItems)
      .where(eq(importItems.jobId, jobId))
      .orderBy(asc(importItems.position));
  }

  before(async () => {
    const created = await auth.api.createUser({
      body: {
        email: `processing-${stamp}@chatel.test`,
        password: "test-password-1",
        name: "Processing",
        role: ROLES.BUSINESS_OWNER,
      },
    });
    userId = created.user.id;
    await db
      .insert(categories)
      .values({ id: categoryId, name: `Processing ${stamp}` });
    for (const [id, slug] of [
      [storeId, `processing-${stamp}`],
      [otherStoreId, `processing-other-${stamp}`],
    ] as const) {
      await db.insert(stores).values({
        id,
        name: slug,
        slug,
        email: `${slug}@chatel.test`,
        categoryId,
        ownerUserId: userId,
      });
    }
    await db.insert(products).values([
      { id: ids.coffee, storeId, name: "Café molido 400 g", sku: "CAF-400" },
      { id: ids.bread, storeId, name: "Pan dulce" },
      { id: ids.cupA, storeId, name: "Taza" },
      { id: ids.cupB, storeId, name: "taza" },
      {
        id: ids.deleted,
        storeId,
        name: "Viejo",
        sku: "OLD-1",
        deletedAt: new Date(),
      },
      { id: ids.foreign, storeId: otherStoreId, name: "Ajena", sku: "TAZ-01" },
    ]);
  });

  after(async () => {
    await db.delete(importJobs).where(eq(importJobs.userId, userId));
    await db
      .delete(products)
      .where(inArray(products.storeId, [storeId, otherStoreId]));
    await db
      .delete(productCategories)
      .where(inArray(productCategories.storeId, [storeId, otherStoreId]));
    await db.delete(stores).where(inArray(stores.id, [storeId, otherStoreId]));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.delete(user).where(eq(user.id, userId));
  });

  it("extracts a sheet, validates and matches every row, and moves the job to review", async () => {
    const filler = Array.from(
      { length: 250 },
      (_, index) => `F-${index},Relleno ${index},${index + 1},NIO`,
    );
    const csv = [
      "Código,Producto,Precio,Moneda",
      "caf-400,Café molido 400 g,180,NIO",
      ",PAN  DULCE,15,NIO",
      "TAZ-01,Taza nueva,5.5,NIO",
      ",Taza,3,NIO",
      "OLD-1,Viejo,10,NIO",
      ",Sin precio,Consultar,NIO",
      "CAF-400,Duplicado,200,NIO",
      ...filler,
    ].join("\n");
    const message = await createJob("sheet", new TextEncoder().encode(csv));

    const handler = createImportJobHandler({
      env,
      storage,
      extractSheet: (aiEnv, bytes) =>
        extractProductsFromSheet(aiEnv, bytes, {
          client: mappingClient({
            name: "Producto",
            description: null,
            price: "Precio",
            currency: "Moneda",
            sku: "Código",
            stock: null,
            category: null,
            variant: null,
          }),
        }),
      categorize: async (_env, products) => products.map(() => null),
    });
    assert.equal(await handler(message, { attempt: 1 }), undefined);

    const job = await jobRow(message.jobId);
    assert.equal(job.status, "review");
    assert.equal(job.totalItems, 257);
    assert.equal(job.error, null);
    assert.deepEqual(job.columnMapping, {
      headers: ["Código", "Producto", "Precio", "Moneda"],
      fields: {
        name: "Producto",
        description: null,
        price: "Precio",
        currency: "Moneda",
        sku: "Código",
        stock: null,
        category: null,
        variant: null,
      },
    });

    const items = await itemsOf(message.jobId);
    assert.equal(items.length, 257, "all chunks saved");
    assert.deepEqual(
      items.map((item) => item.position),
      items.map((_, index) => index),
    );

    const summary = items.slice(0, 7).map((item) => ({
      row: item.sourceRow,
      action: item.action,
      match: item.matchedProductId,
      valid: item.valid,
    }));
    assert.deepEqual(summary, [
      // SKU matches ignoring case.
      { row: 2, action: "update", match: ids.coffee, valid: true },
      // No SKU: the normalized name matches.
      { row: 3, action: "update", match: ids.bread, valid: true },
      // Another store's SKU does not count.
      { row: 4, action: "create", match: null, valid: true },
      // Two products are named "Taza": ambiguous, so create.
      { row: 5, action: "create", match: null, valid: true },
      // A deleted product does not count.
      { row: 6, action: "create", match: null, valid: true },
      // Invalid items are kept, with their errors.
      { row: 7, action: "create", match: null, valid: false },
      // A SKU repeated in the file is flagged.
      { row: 8, action: "update", match: ids.coffee, valid: false },
    ]);

    assert.deepEqual(items[5]?.errors, [
      { path: "price", message: 'No pudimos leer el precio "Consultar".' },
    ]);
    assert.match(
      items[6]?.errors?.[0]?.message ?? "",
      /producto 1 del archivo/,
    );
    assert.equal(items[0]?.data.name, "Café molido 400 g");
    assert.equal(items[0]?.errors, null);
  });

  it("extracts an image and flattens validation errors", async () => {
    const message = await createJob("image", png);
    let mimeSeen = "";
    const handler = createImportJobHandler({
      env,
      storage,
      extractImage: async (_env, _bytes, mime) => {
        mimeSeen = mime;
        return [
          {
            name: "Café molido 400 g",
            price: 185,
            currency: "NIO",
            sku: "CAF-400",
          },
          { name: "Té verde" },
          "no es un producto",
        ];
      },
    });
    await handler(message, { attempt: 1 });

    assert.equal(mimeSeen, "image/png");
    const job = await jobRow(message.jobId);
    assert.equal(job.status, "review");
    assert.equal(job.totalItems, 3);

    const items = await itemsOf(message.jobId);
    assert.equal(items[0]?.action, "update");
    assert.equal(items[0]?.matchedProductId, ids.coffee);
    assert.equal(items[0]?.sourceRow, null);
    // No currency in the image: NIO is filled in.
    assert.equal(items[1]?.data.currency, "NIO");
    assert.deepEqual(items[1]?.errors, [
      { path: "price", message: "Falta el precio." },
    ]);
    assert.equal(items[1]?.valid, false);
    assert.deepEqual(items[2]?.data, { currency: "NIO" });
    assert.ok(
      items[2]?.errors?.some((error) => error.message === "Falta el nombre."),
    );
  });

  it("gives the image model the store's categories and uses the store's spelling", async () => {
    await db.insert(productCategories).values([
      { id: randomUUID(), storeId, name: "Bebidas" },
      { id: randomUUID(), storeId: otherStoreId, name: "Ajena" },
    ]);
    const message = await createJob("image", png);
    let categoriesSeen: string[] = [];
    const handler = createImportJobHandler({
      env,
      storage,
      extractImage: async (_env, _bytes, _mime, options) => {
        categoriesSeen = options.categories;
        return [
          { name: "Coca-Cola", price: 35, category: "  bébidas " },
          { name: "Tres leches", price: 90, category: "Postres" },
          { name: "Sin sección", price: 10 },
        ];
      },
    });
    await handler(message, { attempt: 1 });

    assert.deepEqual(categoriesSeen, ["Bebidas"], "only this store's");
    const items = await itemsOf(message.jobId);
    assert.deepEqual(
      items.map((item) => item.data.category),
      ["Bebidas", "Postres", undefined],
    );
    assert.ok(items.every((item) => item.valid));
  });

  it("gives sheet rows without a category the one the model perceives", async () => {
    const message = await createJob("sheet", new TextEncoder().encode("x"));
    let asked: { names: string[]; categories: string[] } | null = null;
    const sheetRow = (
      rowNumber: number,
      name: string,
      category: string | null,
    ) => ({
      rowNumber,
      issues: [],
      data: {
        name,
        description: null,
        price: 10,
        currency: "NIO" as const,
        sku: null,
        stock: null,
        category,
      },
    });
    const handler = createImportJobHandler({
      env,
      storage,
      extractSheet: async () => ({
        headers: ["Producto", "Precio", "Categoría"],
        mapping: {
          name: "Producto",
          description: null,
          price: "Precio",
          currency: null,
          sku: null,
          stock: null,
          category: "Categoría",
        },
        rows: [
          sheetRow(2, "Leche entera", "Lácteos"),
          sheetRow(3, "Pepsi 1 L", null),
          sheetRow(4, "Artículo 77", null),
        ],
      }),
      categorize: async (_env, products, options) => {
        asked = {
          names: products.map((product) => product.name),
          categories: options.categories,
        };
        return ["bebidas", null];
      },
    });
    await handler(message, { attempt: 1 });

    assert.deepEqual(asked, {
      names: ["Pepsi 1 L", "Artículo 77"],
      categories: ["Bebidas"],
    });
    const items = await itemsOf(message.jobId);
    assert.deepEqual(
      items.map((item) => item.data.category),
      ["Lácteos", "Bebidas", null],
      "the store's spelling, and none when doubtful",
    );
    assert.equal((await jobRow(message.jobId)).status, "review");
  });

  it("imports sheet rows without categories when categorizing fails", async () => {
    const message = await createJob("sheet", new TextEncoder().encode("x"));
    const handler = createImportJobHandler({
      env,
      storage,
      extractSheet: async () => ({
        headers: ["Producto", "Precio"],
        mapping: {
          name: "Producto",
          description: null,
          price: "Precio",
          currency: null,
          sku: null,
          stock: null,
          category: null,
          variant: null,
        },
        rows: [
          {
            rowNumber: 2,
            issues: [],
            data: {
              name: "Pepsi 1 L",
              description: null,
              price: 10,
              currency: null,
              sku: null,
              stock: null,
              category: null,
              variant: null,
            },
          },
        ],
      }),
      categorize: async () => {
        throw new AiExtractionError({
          code: "OVERLOADED",
          message: "busy",
          retryable: true,
        });
      },
    });
    assert.equal(await handler(message, { attempt: 1 }), undefined);
    assert.equal((await jobRow(message.jobId)).status, "review");
    const [item] = await itemsOf(message.jobId);
    assert.equal(item?.data.category, null);
  });

  it("retries a retryable failure with backoff, then fails on the last attempt", async () => {
    const message = await createJob("image", png);
    const overloaded = new AiExtractionError({
      code: "OVERLOADED",
      message: "busy",
      status: 529,
      retryable: true,
    });
    const handler = createImportJobHandler({
      env,
      storage,
      extractImage: async () => {
        throw overloaded;
      },
      retryDelay: (attempt) => attempt * 1000,
    });

    for (let attempt = 1; attempt < maxImportAttempts; attempt += 1) {
      assert.deepEqual(await handler(message, { attempt }), {
        retryAfterMs: attempt * 1000,
      });
      assert.equal((await jobRow(message.jobId)).status, "queued");
    }

    assert.equal(
      await handler(message, { attempt: maxImportAttempts }),
      undefined,
    );
    const job = await jobRow(message.jobId);
    assert.equal(job.status, "failed");
    assert.match(job.error ?? "", /no respondió/);
    assert.equal((await itemsOf(message.jobId)).length, 0);
  });

  it("fails at once on a non-retryable error, keeping the reader's message", async () => {
    const message = await createJob("sheet", new TextEncoder().encode("x"));
    const handler = createImportJobHandler({
      env,
      storage,
      extractSheet: async () => {
        throw new SheetImportError(
          "TOO_MANY_ROWS",
          "La hoja tiene 9.000 filas.",
        );
      },
    });
    assert.equal(await handler(message, { attempt: 1 }), undefined);
    const job = await jobRow(message.jobId);
    assert.equal(job.status, "failed");
    assert.equal(job.error, "La hoja tiene 9.000 filas.");
  });

  it("treats storage trouble as retryable", async () => {
    const message = await createJob("image", png);
    files.delete(message.storageKey);
    const handler = createImportJobHandler({
      env,
      storage,
      extractImage: async () => [],
      retryDelay: () => 5,
    });
    assert.deepEqual(await handler(message, { attempt: 1 }), {
      retryAfterMs: 5,
    });
    assert.equal((await jobRow(message.jobId)).status, "queued");
  });

  it("processes a job once, and a rerun replaces its items instead of adding to them", async () => {
    const message = await createJob("image", png);
    let calls = 0;
    const handler = createImportJobHandler({
      env,
      storage,
      extractImage: async () => {
        calls += 1;
        return [{ name: "Uno", price: 1, currency: "NIO" }];
      },
    });

    await handler(message, { attempt: 1 });
    // A second delivery finds the job in review and does nothing.
    await handler(message, { attempt: 1 });
    assert.equal(calls, 1);

    await db
      .update(importJobs)
      .set({ status: "queued" })
      .where(eq(importJobs.id, message.jobId));
    await handler(message, { attempt: 1 });
    assert.equal(calls, 2);
    assert.equal((await itemsOf(message.jobId)).length, 1);
  });

  it("requeues jobs a restart left queued or processing", async () => {
    const queued = await createJob("sheet", new Uint8Array([1]));
    const cutOff = await createJob("image", png, "processing");
    const done = await createJob("image", png, "review");

    const sent: ImportJobMessage[] = [];
    await requeueUnfinishedImports({
      async enqueue(message) {
        sent.push(message);
      },
    });

    const sentIds = sent.map((message) => message.jobId);
    assert.ok(sentIds.includes(queued.jobId));
    assert.ok(sentIds.includes(cutOff.jobId));
    assert.ok(!sentIds.includes(done.jobId));
    assert.equal((await jobRow(cutOff.jobId)).status, "queued");
    assert.equal(
      sent.find((message) => message.jobId === cutOff.jobId)?.mime,
      "image/png",
    );
  });
  it("takes over a processing job only after its claim lapses", async () => {
    const message = await createJob("image", png, "processing");
    let calls = 0;
    const handler = createImportJobHandler({
      env,
      storage,
      extractImage: async () => {
        calls += 1;
        return [{ name: "Uno", price: 1, currency: "NIO" }];
      },
    });

    // A consumer claimed it a moment ago and may still be working.
    await pool.query(
      "update import_jobs set claimed_at = now() where id = $1",
      [message.jobId],
    );
    await handler(message, { attempt: 2 });
    assert.equal(calls, 0);
    assert.equal((await jobRow(message.jobId)).status, "processing");

    // That consumer died 17 minutes ago: a redelivery takes the job over.
    await pool.query(
      "update import_jobs set claimed_at = now() - interval '17 minutes' where id = $1",
      [message.jobId],
    );
    await handler(message, { attempt: 2 });
    assert.equal(calls, 1);
    assert.equal((await jobRow(message.jobId)).status, "review");
  });

  it("records when a job is claimed and clears it on release", async () => {
    const message = await createJob("image", png);
    let claimedAt: Date | null = null;
    const handler = createImportJobHandler({
      env,
      storage,
      extractImage: async () => {
        claimedAt = (await jobRow(message.jobId)).claimedAt;
        throw new AiExtractionError({
          code: "OVERLOADED",
          message: "busy",
          retryable: true,
        });
      },
      retryDelay: () => 5,
    });

    assert.deepEqual(await handler(message, { attempt: 1 }), {
      retryAfterMs: 5,
    });
    assert.ok(claimedAt);
    const row = await jobRow(message.jobId);
    assert.equal(row.status, "queued");
    assert.equal(row.claimedAt, null);
  });

  it("requeues long-queued jobs and lapsed processing ones, not recent or live ones", async () => {
    const oldQueued = await createJob("sheet", new Uint8Array([1]));
    const recentQueued = await createJob("sheet", new Uint8Array([1]));
    const lapsed = await createJob("image", png, "processing");
    const live = await createJob("image", png, "processing");
    await pool.query(
      "update import_jobs set updated_at = now() - interval '20 minutes' where id = $1",
      [oldQueued.jobId],
    );
    await pool.query(
      "update import_jobs set claimed_at = now() - interval '20 minutes' where id = $1",
      [lapsed.jobId],
    );
    await pool.query(
      "update import_jobs set claimed_at = now() where id = $1",
      [live.jobId],
    );

    const sent: ImportJobMessage[] = [];
    await requeueStaleImports({
      async enqueue(message) {
        sent.push(message);
      },
    });

    const sentIds = sent.map((message) => message.jobId);
    assert.ok(sentIds.includes(oldQueued.jobId));
    assert.ok(sentIds.includes(lapsed.jobId));
    assert.ok(!sentIds.includes(recentQueued.jobId));
    assert.ok(!sentIds.includes(live.jobId));
    assert.equal((await jobRow(lapsed.jobId)).status, "queued");
    assert.equal((await jobRow(live.jobId)).status, "processing");
  });

  it("fails unfinished jobs from the dead letter queue and leaves finished ones", async () => {
    const stuck = await createJob("image", png, "processing");
    const reviewed = await createJob("image", png, "review");
    const acked: string[] = [];
    const deliver = (body: unknown, id: string) => ({
      id,
      body,
      attempts: 1,
      ack: () => acked.push(id),
      retry: () => assert.fail("a dead letter is never retried"),
    });

    await consumeDeadImportMessages([
      deliver(stuck, "m1"),
      deliver(reviewed, "m2"),
      deliver({ nonsense: true }, "m3"),
    ]);

    assert.deepEqual(acked, ["m1", "m2", "m3"]);
    const failed = await jobRow(stuck.jobId);
    assert.equal(failed.status, "failed");
    assert.ok(failed.error);
    assert.equal((await jobRow(reviewed.jobId)).status, "review");
  });
});

describe("cloudflare queue consumer", () => {
  const job = {
    jobId: randomUUID(),
    userId: "user",
    kind: "image" as const,
    storageKey: "imports/user/job/a.png",
    mime: "image/png",
  };

  function delivery(body: unknown, attempts = 1) {
    const outcome: { acked: boolean; retry?: { delaySeconds?: number } } = {
      acked: false,
    };
    return {
      outcome,
      message: {
        id: randomUUID(),
        body,
        attempts,
        ack: () => {
          outcome.acked = true;
        },
        retry: (options: { delaySeconds?: number } = {}) => {
          outcome.retry = options;
        },
      },
    };
  }

  it("acks a finished job, retries with the handler's delay, and passes the attempt", async () => {
    const done = delivery(job, 1);
    const later = delivery(job, 2);
    const attempts: number[] = [];

    await consumeImportMessages(
      [done.message, later.message],
      async (_message, { attempt }) => {
        attempts.push(attempt);
        return attempt === 2 ? { retryAfterMs: 60_500 } : undefined;
      },
    );

    assert.deepEqual(attempts, [1, 2]);
    assert.equal(done.outcome.acked, true);
    assert.equal(done.outcome.retry, undefined);
    assert.equal(later.outcome.acked, false);
    assert.deepEqual(later.outcome.retry, { delaySeconds: 61 });
  });

  it("retries a message whose handler throws, and drops one that is not a job", async () => {
    const broken = delivery(job);
    const garbage = delivery({ jobId: "not-a-uuid" });
    let calls = 0;

    await consumeImportMessages([broken.message, garbage.message], async () => {
      calls += 1;
      throw new Error("database is down");
    });

    assert.equal(calls, 1);
    assert.deepEqual(broken.outcome.retry, {});
    assert.equal(broken.outcome.acked, false);
    assert.equal(garbage.outcome.acked, true);
  });

  it("sends jobs through the queue binding once the Worker switches to it", async () => {
    const sent: unknown[] = [];
    setImportQueue(
      cloudflareImportQueue({
        async send(body) {
          sent.push(body);
        },
      }),
    );
    try {
      await importQueue.enqueue(job);
    } finally {
      setImportQueue(null);
    }
    assert.deepEqual(sent, [job]);
    await assert.rejects(
      cloudflareImportQueue({ async send() {} }).enqueue({
        ...job,
        jobId: "nope",
      }),
    );
  });
});

describe("in-process import queue", () => {
  it("delivers again after the delay a handler asks for, with the attempt raised", async () => {
    const queue = inProcessImportQueue();
    const attempts: number[] = [];
    const finished = new Promise<void>((resolve) => {
      queue.setHandler(async (_message, { attempt }) => {
        attempts.push(attempt);
        if (attempt < 3) {
          return { retryAfterMs: 5 };
        }
        resolve();
        return undefined;
      });
    });

    await queue.enqueue({
      jobId: randomUUID(),
      userId: "user",
      kind: "image",
      storageKey: "imports/user/job/a.png",
      mime: "image/png",
    });
    // Retry timers are unref'd so they never hold the process open; in the
    // server the HTTP listener does. Hold the loop open while waiting.
    const keepAlive = setInterval(() => undefined, 1000);
    try {
      await finished;
    } finally {
      clearInterval(keepAlive);
    }
    assert.deepEqual(attempts, [1, 2, 3]);
  });

  it("backs off exponentially with jitter", () => {
    assert.equal(
      retryDelayMs(1, () => 0),
      30_000,
    );
    assert.equal(
      retryDelayMs(2, () => 0),
      60_000,
    );
    assert.equal(
      retryDelayMs(3, () => 1),
      144_000,
    );
  });
});
