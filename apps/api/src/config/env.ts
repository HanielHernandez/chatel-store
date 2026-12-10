import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const packageRoot = fileURLToPath(new URL("../..", import.meta.url));

function loadEnvFile(filename: string, override: boolean) {
  const path = resolve(packageRoot, filename);
  if (!existsSync(path)) {
    return;
  }

  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const separator = trimmed.indexOf("=");
    if (separator === -1) {
      continue;
    }

    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (override || process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadEnvFile(".env", false);
loadEnvFile(".env.local", true);

const localAuthSecret = "dev-only-chatel-auth-secret-change-me";
const localMeilisearchKey = "chatel-local-meilisearch-master-key";

const optionalText = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().min(1).optional(),
);

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z
    .url()
    .default("postgresql://chatel:chatel@localhost:5433/chatel"),
  BETTER_AUTH_SECRET: z.string().min(32).default(localAuthSecret),
  BETTER_AUTH_URL: z.url().default("http://localhost:3001"),
  WEB_ORIGIN: z.url().default("http://localhost:3000"),
  SUPER_ADMIN_EMAIL: z.email().default("admin@chatel.local"),
  SUPER_ADMIN_NAME: z.string().min(1).default("Chatel Super Admin"),
  SUPER_ADMIN_PASSWORD: z.string().min(8).default("chatel-local-admin"),
  RESEND_API_KEY: optionalText,
  RESEND_FROM_EMAIL: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.email().optional(),
  ),
  R2_ACCESS_KEY_ID: optionalText,
  R2_SECRET_ACCESS_KEY: optionalText,
  R2_ENDPOINT: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.url().optional(),
  ),
  R2_BUCKET: optionalText,
  R2_PUBLIC_URL: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.url().optional(),
  ),
  // Private files such as import uploads. "local" writes under UPLOADS_DIR;
  // "r2" uses R2_PRIVATE_BUCKET with the R2 credentials above.
  FILE_STORAGE: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.enum(["local", "r2"]).default("local"),
  ),
  UPLOADS_DIR: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().min(1).default(resolve(packageRoot, "uploads")),
  ),
  R2_PRIVATE_BUCKET: optionalText,
  // Catalog image extraction. Without it, image imports cannot be processed.
  ANTHROPIC_API_KEY: optionalText,
  // Public product search. The defaults match docker-compose.yml.
  MEILISEARCH_HOST: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.url().default("http://localhost:7700"),
  ),
  MEILISEARCH_API_KEY: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().min(1).default(localMeilisearchKey),
  ),
  MEILISEARCH_INDEX_PREFIX: z.preprocess(
    (value) => (value === undefined ? "" : value),
    z
      .string()
      .regex(/^[a-zA-Z0-9_-]*$/)
      .max(50),
  ),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv): Env {
  return envSchema.parse(source);
}

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    console.error("Invalid environment variables:");
    for (const issue of parsed.error.issues) {
      const path = issue.path.join(".") || "environment";
      console.error(`- ${path}: ${issue.message}`);
    }
    process.exit(1);
  }

  if (
    parsed.data.NODE_ENV === "production" &&
    parsed.data.BETTER_AUTH_SECRET === localAuthSecret
  ) {
    console.error(
      "BETTER_AUTH_SECRET must be set to a unique value in production.",
    );
    process.exit(1);
  }

  if (
    parsed.data.NODE_ENV === "production" &&
    parsed.data.MEILISEARCH_API_KEY === localMeilisearchKey
  ) {
    console.error(
      "MEILISEARCH_API_KEY must be set to a unique value in production.",
    );
    process.exit(1);
  }

  return parsed.data;
}

export const env = loadEnv();
