import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { products, stores } from "./catalog.js";

export const importJobKinds = ["image", "sheet"] as const;

export type ImportJobKind = (typeof importJobKinds)[number];

/**
 * queued -> processing -> review -> completed; processing -> failed.
 * A failed job can be queued again.
 */
export const importJobStatuses = [
  "queued",
  "processing",
  "review",
  "completed",
  "failed",
] as const;

export type ImportJobStatus = (typeof importJobStatuses)[number];

export const importItemActions = ["create", "update", "skip"] as const;

export type ImportItemAction = (typeof importItemActions)[number];

/** One validation problem on an import item, from ProductImportSchema. */
export type ImportItemError = {
  path: string;
  message: string;
};

/**
 * One uploaded file to extract products from. `storage_key` points at the
 * original in private storage; `original_filename` is for display only and
 * never used as a path.
 */
export const importJobs = pgTable(
  "import_jobs",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    kind: varchar("kind", { length: 10 }).$type<ImportJobKind>().notNull(),
    storageKey: text("storage_key").notNull(),
    originalFilename: varchar("original_filename", { length: 255 }).notNull(),
    status: varchar("status", { length: 20 })
      .$type<ImportJobStatus>()
      .notNull()
      .default("queued"),
    totalItems: integer("total_items").default(0).notNull(),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("import_jobs_user_id_idx").on(table.userId),
    index("import_jobs_store_id_idx").on(table.storeId),
    check("import_jobs_kind_check", sql`${table.kind} in ('image', 'sheet')`),
    check(
      "import_jobs_status_check",
      sql`${table.status} in ('queued', 'processing', 'review', 'completed', 'failed')`,
    ),
    check("import_jobs_total_items_check", sql`${table.totalItems} >= 0`),
  ],
);

/**
 * One extracted product candidate. `data` holds the values as extracted,
 * which may be incomplete; `valid` and `errors` record whether they pass
 * ProductImportSchema. `matched_product_id` is the existing product an
 * `update` item would change; it becomes null if that product is deleted,
 * so confirming an import must check it again.
 */
export const importItems = pgTable(
  "import_items",
  {
    id: text("id").primaryKey(),
    jobId: text("job_id")
      .notNull()
      .references(() => importJobs.id, { onDelete: "cascade" }),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
    valid: boolean("valid").default(false).notNull(),
    errors: jsonb("errors").$type<ImportItemError[] | null>(),
    action: varchar("action", { length: 10 })
      .$type<ImportItemAction>()
      .notNull()
      .default("create"),
    matchedProductId: text("matched_product_id").references(() => products.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("import_items_job_id_idx").on(table.jobId),
    check(
      "import_items_action_check",
      sql`${table.action} in ('create', 'update', 'skip')`,
    ),
  ],
);
