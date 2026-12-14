import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { env } from "../../config/env.js";
import { db, pool } from "../../db/client.js";
import { type FileKind, files } from "../../db/schema/files.js";
import { headPublicObject } from "../../services/file-storage/s3.js";

// `pnpm files:backfill`: creates the `file` rows of images saved before
// files were kept (product photos, logos, covers, profile pictures), reads
// their sizes from storage, and points the rows that show them at them.
// Running it again only picks up what is still missing.

type Candidate = {
  url: string;
  kind: FileKind;
  store_id: string | null;
  user_id: string | null;
};

function contentTypeOf(key: string): string {
  const lower = key.toLowerCase();
  if (lower.endsWith(".png")) {
    return "image/png";
  }
  if (lower.endsWith(".webp")) {
    return "image/webp";
  }
  return "image/jpeg";
}

async function backfill(base: string): Promise<number> {
  const prefix = `${base}/%`;
  const result = await db.execute<Candidate>(sql`
    select pi.url, 'product' as kind, p.store_id, s.owner_user_id as user_id
    from product_image pi
    join product p on p.id = pi.product_id
    join store s on s.id = p.store_id
    where pi.file_id is null and pi.url like ${prefix}
    union all
    select logo_url, 'logo', id, owner_user_id from store
    where logo_file_id is null and logo_url like ${prefix}
    union all
    select cover_image_url, 'cover', id, owner_user_id from store
    where cover_file_id is null and cover_image_url like ${prefix}
    union all
    select image, 'avatar', null, id from "user"
    where image_file_id is null and image like ${prefix}
  `);

  // One file per URL: the first place it is shown decides its kind.
  const candidates = new Map<string, Candidate>();
  for (const row of result.rows) {
    if (!candidates.has(row.url)) {
      candidates.set(row.url, row);
    }
  }

  let created = 0;
  for (const candidate of candidates.values()) {
    const key = candidate.url.slice(base.length + 1);
    const head = await headPublicObject(key);
    const inserted = await db
      .insert(files)
      .values({
        id: randomUUID(),
        key,
        url: candidate.url,
        kind: candidate.kind,
        contentType: head?.contentType ?? contentTypeOf(key),
        bytes: head?.bytes ?? null,
        storeId: candidate.store_id,
        uploadedByUserId: candidate.user_id,
      })
      .onConflictDoNothing()
      .returning({ id: files.id });
    created += inserted.length;
  }

  await db.transaction(async (tx) => {
    await tx.execute(sql`
      update product_image pi set file_id = f.id
      from file f where pi.file_id is null and f.url = pi.url
    `);
    await tx.execute(sql`
      update store s set logo_file_id = f.id
      from file f where s.logo_file_id is null and f.url = s.logo_url
    `);
    await tx.execute(sql`
      update store s set cover_file_id = f.id
      from file f where s.cover_file_id is null and f.url = s.cover_image_url
    `);
    await tx.execute(sql`
      update "user" u set image_file_id = f.id
      from file f where u.image_file_id is null and f.url = u.image
    `);
  });

  return created;
}

const base = env.R2_PUBLIC_URL?.replace(/\/$/, "");
if (!base) {
  console.error(
    "R2_PUBLIC_URL is not set: there is no public storage to read.",
  );
  process.exitCode = 1;
  await pool.end();
} else {
  try {
    const created = await backfill(base);
    console.log(`Created ${created} file row(s).`);
  } catch (error) {
    console.error(
      "Backfill failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
