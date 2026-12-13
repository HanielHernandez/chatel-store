import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { eq, inArray } from "drizzle-orm";

process.env.NODE_ENV = "test";
process.env.FILE_STORAGE = "local";
const uploadsDir = mkdtempSync(join(tmpdir(), "chatel-imports-"));
process.env.UPLOADS_DIR = uploadsDir;

const { app } = await import("../src/app.ts");
const { auth } = await import("../src/auth/auth.ts");
const { ROLES } = await import("../src/auth/roles.ts");
const { db, pool } = await import("../src/db/client.ts");
const { user } = await import("../src/db/schema/auth.ts");
const { categories, stores } = await import("../src/db/schema/catalog.ts");
const { importItems, importJobs } = await import("../src/db/schema/imports.ts");
const { ownerSubscriptions, plans } = await import("../src/db/schema/plans.ts");
const { importQueue } = await import("../src/modules/imports/queue.ts");
const { dailyImportLimit } = await import("../src/modules/imports/service.ts");
const { setImportImageStorage } = await import(
  "../src/services/file-storage/private.ts"
);

type ImportJobMessage =
  import("../src/modules/imports/queue.ts").ImportJobMessage;

const origin = "http://localhost:3001";
const password = "test-password-1";

async function databaseReady(): Promise<boolean> {
  try {
    await pool.query('select 1 from "import_jobs" limit 1');
    return true;
  } catch {
    return false;
  }
}

const ready = await databaseReady();

function sessionCookie(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

const xlsx = new Uint8Array([
  0x50,
  0x4b,
  0x03,
  0x04,
  ...Buffer.from("....xl/workbook.xml...."),
]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const csv = new TextEncoder().encode("nombre,precio\nCafé,180\n");

/** In-memory stand-in for the private R2 bucket. */
const bucket = new Map<string, Uint8Array>();
setImportImageStorage({
  async put({ key, body }) {
    bucket.set(key, body);
  },
  async get(key) {
    const body = bucket.get(key);
    if (!body) throw new Error("missing");
    return body;
  },
  async delete(key) {
    bucket.delete(key);
  },
  async createUploadUrl({ key, contentType }) {
    return `https://r2.test/${key}?type=${encodeURIComponent(contentType)}`;
  },
  async size(key) {
    return bucket.get(key)?.length ?? null;
  },
});

function upload(
  cookie: string,
  fields: { storeId?: string; file?: File },
): Promise<Response> {
  const form = new FormData();
  if (fields.storeId) {
    form.set("storeId", fields.storeId);
  }
  if (fields.file) {
    form.set("file", fields.file);
  }
  return app.request("/api/imports", {
    method: "POST",
    headers: { origin, cookie },
    body: form,
  });
}

function post(path: string, cookie: string, body?: unknown): Promise<Response> {
  return app.request(path, {
    method: "POST",
    headers: { origin, cookie, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function get(path: string, cookie?: string): Promise<Response> {
  return app.request(path, {
    headers: cookie ? { origin, cookie } : { origin },
  });
}

function storedFiles(): string[] {
  return readdirSync(uploadsDir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
}

describe("import routes", {
  skip: ready ? false : "import tables are not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const categoryId = randomUUID();
  const userIds: string[] = [];
  const storeIds: string[] = [];
  const messages: ImportJobMessage[] = [];
  // These tests are about the daily limit, so the plan doesn't limit them.
  const unlimitedPlanId = `imports-unlimited-${stamp}`;
  const owner = { id: "", cookie: "", storeId: randomUUID() };
  const other = { id: "", cookie: "", storeId: randomUUID() };

  async function account(label: string) {
    const email = `${label}-${stamp}@chatel.test`;
    const created = await auth.api.createUser({
      body: { email, password, name: label, role: ROLES.BUSINESS_OWNER },
    });
    userIds.push(created.user.id);
    await db.insert(ownerSubscriptions).values({
      userId: created.user.id,
      planId: unlimitedPlanId,
      price: 0,
    });
    const signIn = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(signIn.status, 200);
    return { id: created.user.id, cookie: sessionCookie(signIn) };
  }

  async function store(id: string, ownerUserId: string) {
    storeIds.push(id);
    await db.insert(stores).values({
      id,
      name: `Tienda ${stamp}`,
      slug: `imports-${id.slice(0, 8)}`,
      email: `store-${id.slice(0, 8)}@chatel.test`,
      categoryId,
      ownerUserId,
    });
  }

  before(async () => {
    importQueue.setHandler(async (message) => {
      messages.push(message);
    });
    await db
      .insert(categories)
      .values({ id: categoryId, name: `Imports ${stamp}` });
    await db
      .insert(plans)
      .values({ id: unlimitedPlanId, name: "Ilimitado", price: 0 });
    Object.assign(owner, await account("importer"));
    Object.assign(other, await account("other"));
    await store(owner.storeId, owner.id);
    await store(other.storeId, other.id);
  });

  after(async () => {
    importQueue.setHandler(null);
    await db.delete(importJobs).where(inArray(importJobs.userId, userIds));
    await db.delete(stores).where(inArray(stores.id, storeIds));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.delete(user).where(inArray(user.id, userIds));
    await db.delete(plans).where(eq(plans.id, unlimitedPlanId));
    rmSync(uploadsDir, { recursive: true, force: true });
  });

  it("requires sign-in", async () => {
    assert.equal((await get("/api/imports")).status, 401);
    const form = new FormData();
    form.set("file", new File([xlsx], "catalogo.xlsx"));
    const response = await app.request("/api/imports", {
      method: "POST",
      headers: { origin },
      body: form,
    });
    assert.equal(response.status, 401);
  });

  it("stores a spreadsheet and waits for /process before queueing it", async () => {
    const response = await upload(owner.cookie, {
      storeId: owner.storeId,
      file: new File([xlsx], "Catálogo Precios.xlsx", {
        type: "application/octet-stream",
      }),
    });
    assert.equal(response.status, 202);
    const { data } = (await response.json()) as { data: { jobId: string } };

    const [job] = await db
      .select()
      .from(importJobs)
      .where(eq(importJobs.id, data.jobId));
    assert.ok(job);
    assert.equal(job.status, "uploaded");
    assert.equal(job.kind, "sheet");
    assert.equal(job.userId, owner.id);
    assert.equal(job.storeId, owner.storeId);
    assert.equal(job.originalFilename, "Catálogo Precios.xlsx");
    assert.equal(
      job.storageKey,
      `imports/${owner.id}/${data.jobId}/catalogo-precios.xlsx`,
    );

    const stored = readFileSync(join(uploadsDir, ...job.storageKey.split("/")));
    assert.deepEqual(new Uint8Array(stored), xlsx);

    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(
      messages.some((message) => message.jobId === data.jobId),
      false,
    );

    const processed = await post(
      `/api/imports/${data.jobId}/process`,
      owner.cookie,
    );
    assert.equal(processed.status, 202);
    assert.equal(
      ((await processed.json()) as { data: { status: string } }).data.status,
      "queued",
    );
    // Repeating it while queued changes nothing and queues nothing more.
    assert.equal(
      (await post(`/api/imports/${data.jobId}/process`, owner.cookie)).status,
      202,
    );
    assert.equal(
      (await post(`/api/imports/${data.jobId}/process`, other.cookie)).status,
      404,
    );
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(
      messages.filter((message) => message.jobId === data.jobId).length,
      1,
    );
    assert.deepEqual(
      messages.find((message) => message.jobId === data.jobId),
      {
        jobId: data.jobId,
        userId: owner.id,
        kind: "sheet",
        storageKey: job.storageKey,
        mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
    );
  });

  it("rejects missing fields, unsupported files, and mismatched names", async () => {
    const before = storedFiles().length;
    const noFile = await upload(owner.cookie, { storeId: owner.storeId });
    assert.equal(noFile.status, 400);

    const noStore = await upload(owner.cookie, {
      file: new File([png], "lista.png"),
    });
    assert.equal(noStore.status, 400);

    for (const file of [
      new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0])], "lista.pdf", {
        type: "image/png",
      }),
      new File([png], "lista.xlsx"),
      new File([png], "lista.csv", { type: "text/csv" }),
    ]) {
      const response = await upload(owner.cookie, {
        storeId: owner.storeId,
        file,
      });
      assert.equal(response.status, 400, file.name);
      const body = (await response.json()) as { error: { code: string } };
      assert.equal(body.error.code, "UNSUPPORTED_FILE", file.name);
    }
    assert.equal(storedFiles().length, before);
  });

  it("rejects files over 10 MB", async () => {
    for (const size of [10 * 1024 * 1024 + 1, 11 * 1024 * 1024]) {
      const content = new Uint8Array(size);
      content.set(png);
      const response = await upload(owner.cookie, {
        storeId: owner.storeId,
        file: new File([content], "grande.png"),
      });
      assert.equal(response.status, 413, String(size));
      const body = (await response.json()) as { error: { code: string } };
      assert.equal(body.error.code, "FILE_TOO_LARGE");
    }
  });

  it("refuses to import into a store the user cannot manage", async () => {
    const response = await upload(owner.cookie, {
      storeId: other.storeId,
      file: new File([csv], "lista.csv"),
    });
    assert.equal(response.status, 403);
  });

  it("shows a job and its items only to its owner", async () => {
    const created = await upload(owner.cookie, {
      storeId: owner.storeId,
      file: new File([csv], "lista.csv"),
    });
    const { data } = (await created.json()) as { data: { jobId: string } };
    await db.insert(importItems).values({
      id: randomUUID(),
      jobId: data.jobId,
      data: { name: "Café", price: 180, currency: "NIO" },
      valid: true,
    });

    const mine = await get(`/api/imports/${data.jobId}`, owner.cookie);
    assert.equal(mine.status, 200);
    const job = (
      (await mine.json()) as {
        data: Record<string, unknown> & { items: { data: unknown }[] };
      }
    ).data;
    assert.equal(job.id, data.jobId);
    assert.equal(job.kind, "sheet");
    assert.equal(job.status, "uploaded");
    assert.equal(Object.hasOwn(job, "storageKey"), false);
    assert.equal(Object.hasOwn(job, "userId"), false);
    assert.deepEqual(
      job.items.map((item) => item.data),
      [{ name: "Café", price: 180, currency: "NIO" }],
    );

    assert.equal(
      (await get(`/api/imports/${data.jobId}`, other.cookie)).status,
      404,
    );
    assert.equal(
      (await get(`/api/imports/${randomUUID()}`, owner.cookie)).status,
      404,
    );
    assert.equal(
      (await get("/api/imports/not-a-uuid", owner.cookie)).status,
      400,
    );
  });

  it("lists only the user's own jobs, newest first", async () => {
    await upload(other.cookie, {
      storeId: other.storeId,
      file: new File([csv], "ajena.csv"),
    });

    const response = await get("/api/imports?pageSize=100", owner.cookie);
    assert.equal(response.status, 200);
    const page = (
      (await response.json()) as {
        data: {
          items: { createdAt: string; storeId: string }[];
          total: number;
        };
      }
    ).data;
    assert.ok(page.total >= 2);
    assert.ok(page.items.every((item) => item.storeId === owner.storeId));
    const times = page.items.map((item) => item.createdAt);
    assert.deepEqual(times, [...times].sort().reverse());
  });

  it(`allows ${dailyImportLimit} imports per user per day`, async () => {
    const limited = await account("limited");
    const limitedStore = randomUUID();
    await store(limitedStore, limited.id);

    await db.insert(importJobs).values(
      Array.from({ length: dailyImportLimit - 1 }, () => ({
        id: randomUUID(),
        userId: limited.id,
        storeId: limitedStore,
        kind: "sheet" as const,
        storageKey: `imports/${limited.id}/${randomUUID()}/seed.csv`,
        originalFilename: "seed.csv",
      })),
    );

    const last = await upload(limited.cookie, {
      storeId: limitedStore,
      file: new File([csv], "lista.csv"),
    });
    assert.equal(last.status, 202);

    const before = storedFiles().length;
    const over = await upload(limited.cookie, {
      storeId: limitedStore,
      file: new File([csv], "lista.csv"),
    });
    assert.equal(over.status, 429);
    assert.ok(Number(over.headers.get("retry-after")) > 0);
    const body = (await over.json()) as { error: { code: string } };
    assert.equal(body.error.code, "RATE_LIMITED");
    assert.equal(storedFiles().length, before);

    // Jobs older than a day no longer count.
    await db
      .update(importJobs)
      .set({ createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) })
      .where(eq(importJobs.userId, limited.id));
    const nextDay = await upload(limited.cookie, {
      storeId: limitedStore,
      file: new File([csv], "lista.csv"),
    });
    assert.equal(nextDay.status, 202);
  });

  it("counts concurrent uploads against the same limit", async () => {
    const racer = await account("racer");
    const racerStore = randomUUID();
    await store(racerStore, racer.id);

    await db.insert(importJobs).values(
      Array.from({ length: dailyImportLimit - 1 }, () => ({
        id: randomUUID(),
        userId: racer.id,
        storeId: racerStore,
        kind: "sheet" as const,
        storageKey: `imports/${racer.id}/${randomUUID()}/seed.csv`,
        originalFilename: "seed.csv",
      })),
    );

    const statuses = (
      await Promise.all(
        Array.from({ length: 3 }, () =>
          upload(racer.cookie, {
            storeId: racerStore,
            file: new File([csv], "lista.csv"),
          }),
        ),
      )
    )
      .map((response) => response.status)
      .sort();
    assert.deepEqual(statuses, [202, 429, 429]);
  });

  it("sends images through a signed upload, then checks them", async () => {
    const viaForm = await upload(owner.cookie, {
      storeId: owner.storeId,
      file: new File([png], "lista.png"),
    });
    assert.equal(viaForm.status, 400);
    assert.equal(
      ((await viaForm.json()) as { error: { code: string } }).error.code,
      "IMAGE_UPLOAD_REQUIRED",
    );

    const started = await post("/api/imports/image-uploads", owner.cookie, {
      storeId: owner.storeId,
      filename: "Menú.PNG",
      contentType: "image/png",
      size: png.length,
    });
    assert.equal(started.status, 201);
    const { data } = (await started.json()) as {
      data: {
        jobId: string;
        uploadUrl: string;
        headers: Record<string, string>;
      };
    };
    assert.equal(data.headers["content-type"], "image/png");
    const key = `imports/${owner.id}/${data.jobId}/menu.png`;
    assert.ok(data.uploadUrl.startsWith(`https://r2.test/${key}`));

    const early = await post(
      `/api/imports/${data.jobId}/upload-complete`,
      owner.cookie,
    );
    assert.equal(early.status, 409);
    assert.equal(
      (await post(`/api/imports/${data.jobId}/process`, owner.cookie)).status,
      409,
    );

    bucket.set(key, png);
    assert.equal(
      (await post(`/api/imports/${data.jobId}/upload-complete`, other.cookie))
        .status,
      404,
    );
    const done = await post(
      `/api/imports/${data.jobId}/upload-complete`,
      owner.cookie,
    );
    assert.equal(done.status, 200);
    const job = (
      (await done.json()) as { data: { status: string; kind: string } }
    ).data;
    assert.equal(job.status, "uploaded");
    assert.equal(job.kind, "image");
    assert.equal(
      (await post(`/api/imports/${data.jobId}/upload-complete`, owner.cookie))
        .status,
      200,
    );

    const processed = await post(
      `/api/imports/${data.jobId}/process`,
      owner.cookie,
    );
    assert.equal(processed.status, 202);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(
      messages.find((message) => message.jobId === data.jobId)?.mime,
      "image/png",
    );
  });

  it("rejects bad image uploads and deletes what arrived", async () => {
    for (const body of [
      { filename: "lista.pdf", contentType: "application/pdf", size: 10 },
      { filename: "lista.jpg", contentType: "image/png", size: 10 },
      {
        filename: "lista.png",
        contentType: "image/png",
        size: 7 * 1024 * 1024 + 1,
      },
    ]) {
      const response = await post("/api/imports/image-uploads", owner.cookie, {
        storeId: owner.storeId,
        ...body,
      });
      assert.ok([400, 413].includes(response.status), body.filename);
    }
    assert.equal(
      (
        await post("/api/imports/image-uploads", owner.cookie, {
          storeId: other.storeId,
          filename: "lista.png",
          contentType: "image/png",
          size: 10,
        })
      ).status,
      403,
    );

    // The browser claimed a PNG but sent something else.
    const started = await post("/api/imports/image-uploads", owner.cookie, {
      storeId: owner.storeId,
      filename: "lista.png",
      contentType: "image/png",
      size: 10,
    });
    const { data } = (await started.json()) as { data: { jobId: string } };
    const key = `imports/${owner.id}/${data.jobId}/lista.png`;
    bucket.set(key, new TextEncoder().encode("not an image"));
    const done = await post(
      `/api/imports/${data.jobId}/upload-complete`,
      owner.cookie,
    );
    assert.equal(done.status, 400);
    assert.equal(bucket.has(key), false);
    assert.equal(
      (await get(`/api/imports/${data.jobId}`, owner.cookie)).status,
      404,
    );
  });
});
