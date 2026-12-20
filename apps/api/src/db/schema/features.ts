import {
  boolean,
  pgTable,
  primaryKey,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { stores } from "./catalog.js";

/**
 * A module that admins turn on for every store or only for some. The keys
 * the code knows are in `featureFlagKeys` (modules/feature-flags); each row
 * is created by the migration that adds its key.
 */
export const featureFlags = pgTable("feature_flag", {
  key: varchar("key", { length: 60 }).primaryKey(),
  name: varchar("name", { length: 80 }).notNull(),
  description: text("description"),
  /** On for every store. Off: only for the stores in `store_feature_flag`. */
  enabledForAll: boolean("enabled_for_all").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
  updatedByUserId: text("updated_by_user_id").references(() => user.id, {
    onDelete: "set null",
  }),
});

/** A store that has a flag on although it is not on for every store. */
export const storeFeatureFlags = pgTable(
  "store_feature_flag",
  {
    flagKey: varchar("flag_key", { length: 60 })
      .notNull()
      .references(() => featureFlags.key, { onDelete: "cascade" }),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [primaryKey({ columns: [table.flagKey, table.storeId] })],
);
