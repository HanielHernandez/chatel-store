import { defineConfig } from "drizzle-kit";
import { env } from "./src/config/env.ts";

export default defineConfig({
  dialect: "postgresql",
  schema: [
    "./src/db/schema/auth.ts",
    "./src/db/schema/oauth.ts",
    "./src/db/schema/catalog.ts",
    "./src/db/schema/files.ts",
    "./src/db/schema/imports.ts",
    "./src/db/schema/orders.ts",
    "./src/db/schema/plans.ts",
    "./src/db/schema/reviews.ts",
    "./src/db/schema/search.ts",
    "./src/db/schema/site.ts",
    "./src/db/schema/stats.ts",
    "./src/db/schema/notifications.ts",
    "./src/db/schema/whatsapp.ts",
    "./src/db/schema/features.ts",
  ],
  out: "./src/db/migrations",
  dbCredentials: {
    url: env.DATABASE_URL,
  },
});
