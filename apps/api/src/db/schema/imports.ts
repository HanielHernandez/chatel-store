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
 * uploading -> uploaded (an image the browser sent straight to storage, once
 * the API has checked it; a spreadsheet starts at uploaded) -> queued when
 * the owner asks to process it -> processing -> review -> completed, or
 * processing -> failed. A failed job can be queued again.
 */
export const importJobStatuses = [
  "uploading",
  "uploaded",
  "queued",
  "processing",
  "review",
  "completed",
  "failed",
] as const;

export type ImportJobStatus = (typeof importJobStatuses)[number];

export const importItemActions = ["create", "update", "skip"] as const;

export type ImportItemAction = (typeof importItemActions)[number];

/** What confirming an import did, kept so a repeated confirm returns it. */
export type ImportConfirmResult = {
  created: number;
  updated: number;
  skipped: number;
  invalid: number;
  /** Product categories the confirm created; missing on older results. */
  categoriesCreated?: number;
  /**
   * Variants written to the created and updated products, from grouped
   * items; missing on older results. `created` and `updated` count
   * products, so a group of three sizes counts once there. Missing when
   * the confirm wrote none.
   */
  variants?: number;
};

/**
 * How a spreadsheet's columns were read: its headers, and for each product
 * field the header it came from, or null.
 */
export type ImportColumnMapping = {
  headers: string[];
  fields: Record<string, string | null>;
};

/** One validation problem on an import item, from ProductImportSchema. */
export type ImportItemError = {
  path: string;
  message: string;
  /** Set on errors the API recomputes, such as a SKU repeated in the import. */
  code?: "DUPLICATE_SKU" | "VARIANT_NAME";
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
    /** Set when the job is confirmed; a repeated confirm returns it. */
    confirmResult: jsonb("confirm_result").$type<ImportConfirmResult | null>(),
    /** For a sheet, the column mapping used; shown to the owner. */
    columnMapping: jsonb("column_mapping").$type<ImportColumnMapping | null>(),
    /**
     * When a consumer moved the job to processing. A job still processing
     * long after this was cut off (a crashed worker), so it may be claimed
     * again.
     */
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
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
      sql`${table.status} in ('uploading', 'uploaded', 'queued', 'processing', 'review', 'completed', 'failed')`,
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
    /** Order within the job, from 0: the order the products appear in the file. */
    position: integer("position").notNull().default(0),
    /** The spreadsheet row the item came from; null for images. */
    sourceRow: integer("source_row"),
    /**
     * Items of one job that share a group become ONE product with a
     * variant per item when confirmed: the first item by position gives the
     * product's name, description, currency, code and category (the API
     * keeps those equal across the group), and each item its own variant
     * name, price and stock. Null for an item that is a product of its own.
     */
    groupId: text("group_id"),
    /** The item's variant name ("500 g") while it is in a group. */
    variantName: varchar("variant_name", { length: 100 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("import_items_job_position_idx").on(table.jobId, table.position),
    check(
      "import_items_action_check",
      sql`${table.action} in ('create', 'update', 'skip')`,
    ),
  ],
);

/**
 * One AI photo analysis for a new product (`POST /api/stores/:id/
 * product-suggestion`), kept to count each user's analyses against the
 * limit. The row is removed when the analysis fails, so only successful
 * ones count. Nothing about the photo or the answer is stored.
 */
export const productSuggestionUses = pgTable(
  "product_suggestion_use",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("product_suggestion_use_user_created_idx").on(
      table.userId,
      table.createdAt,
    ),
  ],
);
