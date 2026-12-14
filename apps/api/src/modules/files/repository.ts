import { inArray, type SQL, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import { type FileKind, files } from "../../db/schema/files.js";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Executor = Transaction | typeof db;

export type FileRow = typeof files.$inferSelect;

export type FileRef = Pick<
  FileRow,
  "id" | "url" | "kind" | "storeId" | "uploadedByUserId"
>;

export async function insertFile(values: {
  id: string;
  key: string;
  url: string;
  name: string | null;
  kind: FileKind;
  contentType: string;
  bytes: number;
  storeId: string | null;
  uploadedByUserId: string;
}): Promise<void> {
  await db.insert(files).values(values);
}

export async function findFilesByUrl(urls: string[]): Promise<FileRef[]> {
  if (urls.length === 0) {
    return [];
  }
  return db
    .select({
      id: files.id,
      url: files.url,
      kind: files.kind,
      storeId: files.storeId,
      uploadedByUserId: files.uploadedByUserId,
    })
    .from(files)
    .where(inArray(files.url, urls));
}

/** The id of the file at a URL, as a subquery: null when there is none. */
export function fileIdAt(url: string | null): SQL {
  return url === null
    ? sql`null`
    : sql`(select ${files.id} from ${files} where ${files.url} = ${url})`;
}

/**
 * Points a store's logo and cover at their files, by their URLs, and gives
 * those files the store when they have none yet.
 */
export async function linkStoreFiles(
  executor: Executor,
  storeId: string,
): Promise<void> {
  await executor.execute(sql`
    update store s set
      logo_file_id = (select f.id from file f where f.url = s.logo_url),
      cover_file_id = (select f.id from file f where f.url = s.cover_image_url)
    where s.id = ${storeId}
  `);
  await executor.execute(sql`
    update file set store_id = ${storeId}
    where store_id is null
      and id in (
        select logo_file_id from store where id = ${storeId}
        union
        select cover_file_id from store where id = ${storeId}
      )
  `);
}

/** Gives a product's image files its store when they have none yet. */
export async function claimProductFiles(
  executor: Executor,
  productId: string,
): Promise<void> {
  await executor.execute(sql`
    update file
    set store_id = (select store_id from product where id = ${productId})
    where store_id is null
      and id in (select file_id from product_image where product_id = ${productId})
  `);
}

/**
 * Whether the file `f` is shown somewhere: on an undeleted product, or as
 * its store's logo or cover.
 */
export const fileInUse = sql.raw(`(
  exists (
    select 1 from product_image pi
    join product p on p.id = pi.product_id
    where pi.file_id = f.id and p.deleted_at is null
  )
  or exists (
    select 1 from store s
    where s.logo_file_id = f.id or s.cover_file_id = f.id
  )
)`);

/**
 * Bytes a store's files use: those in use, plus those uploaded in the last
 * day that are not saved anywhere yet (a form still open). Files removed
 * from a product, or of deleted products, stop counting.
 */
export async function storeFileBytes(storeId: string): Promise<number> {
  const result = await db.execute<{ total: string | null }>(sql`
    select coalesce(sum(f.bytes), 0)::bigint as total
    from file f
    where f.store_id = ${storeId}
      and (f.created_at > now() - interval '1 day' or ${fileInUse})
  `);
  return Number(result.rows[0]?.total ?? 0);
}

export type StoreFileRow = {
  id: string;
  url: string;
  key: string;
  name: string | null;
  kind: FileKind;
  contentType: string;
  bytes: number | null;
  createdAt: Date;
  products: { id: string; name: string }[];
  isLogo: boolean;
  isCover: boolean;
};

export async function listStoreFiles(
  storeId: string,
  filters: {
    kind?: FileKind;
    used?: boolean;
    page: number;
    pageSize: number;
  },
): Promise<{ rows: StoreFileRow[]; total: number }> {
  const conditions = [sql`f.store_id = ${storeId}`];
  if (filters.kind) {
    conditions.push(sql`f.kind = ${filters.kind}`);
  }
  if (filters.used === true) {
    conditions.push(fileInUse);
  } else if (filters.used === false) {
    conditions.push(sql`not ${fileInUse}`);
  }
  const where = sql.join(conditions, sql` and `);

  const [rows, counted] = await Promise.all([
    db.execute<{
      id: string;
      url: string;
      key: string;
      name: string | null;
      kind: FileKind;
      content_type: string;
      bytes: number | null;
      created_at: Date | string;
      products: { id: string; name: string }[];
      is_logo: boolean;
      is_cover: boolean;
    }>(sql`
      select
        f.id, f.url, f.key, f.name, f.kind, f.content_type, f.bytes, f.created_at,
        coalesce((
          select json_agg(json_build_object('id', x.id, 'name', x.name) order by x.name)
          from (
            select distinct p.id, p.name
            from product_image pi
            join product p on p.id = pi.product_id
            where pi.file_id = f.id and p.deleted_at is null
          ) x
        ), '[]'::json) as products,
        exists (select 1 from store s where s.logo_file_id = f.id) as is_logo,
        exists (select 1 from store s where s.cover_file_id = f.id) as is_cover
      from file f
      where ${where}
      order by f.created_at desc, f.id
      limit ${filters.pageSize}
      offset ${(filters.page - 1) * filters.pageSize}
    `),
    db.execute<{ total: number }>(sql`
      select count(*)::int as total from file f where ${where}
    `),
  ]);

  return {
    rows: rows.rows.map((row) => ({
      id: row.id,
      url: row.url,
      key: row.key,
      name: row.name,
      kind: row.kind,
      contentType: row.content_type,
      bytes: row.bytes,
      createdAt: new Date(row.created_at),
      products: row.products,
      isLogo: row.is_logo,
      isCover: row.is_cover,
    })),
    total: counted.rows[0]?.total ?? 0,
  };
}
