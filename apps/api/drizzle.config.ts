import { defineConfig } from "drizzle-kit";
import { env } from "./src/config/env.ts";

export default defineConfig({
  dialect: "postgresql",
  schema: [
    "./src/db/schema/auth.ts",
    "./src/db/schema/catalog.ts",
    "./src/db/schema/imports.ts",
  ],
  out: "./src/db/migrations",
  dbCredentials: {
    url: env.DATABASE_URL,
  },
});
