import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { stores } from "./catalog.js";

export const fileKinds = [
  "product",
  "logo",
  "cover",
  "avatar",
  "banner",
] as const;

export type FileKind = (typeof fileKinds)[number];

/**
 * An image in public storage, with its size. Every upload makes one; the
 * rows that show it (`product_image`, `store` logo and cover, `user`
 * picture) point to it and keep a copy of its URL. A store's files count
 * against its plan storage. Avatars belong to no store; a logo or cover
 * uploaded before its store exists gets one when the store is saved.
 */
export const files = pgTable(
  "file",
  {
    id: text("id").primaryKey(),
    /** The object key in public storage. */
    key: text("key").notNull().unique(),
    url: text("url").notNull().unique(),
    /** The name of the file the user uploaded, for display only. */
    name: varchar("name", { length: 255 }),
    kind: varchar("kind", { length: 20 }).$type<FileKind>().notNull(),
    contentType: varchar("content_type", { length: 50 }).notNull(),
    /** Null only for an old image whose size could not be read. */
    bytes: integer("bytes"),
    storeId: text("store_id").references(() => stores.id, {
      onDelete: "cascade",
    }),
    uploadedByUserId: text("uploaded_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("file_store_id_created_at_idx").on(table.storeId, table.createdAt),
    index("file_uploaded_by_user_id_idx").on(table.uploadedByUserId),
    check(
      "file_kind_check",
      sql`${table.kind} in ('product', 'logo', 'cover', 'avatar', 'banner')`,
    ),
    check("file_bytes_nonnegative", sql`${table.bytes} >= 0`),
  ],
);
