import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const packageRoot = fileURLToPath(new URL("../..", import.meta.url));
const envFile = resolve(packageRoot, ".env");

if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const localAuthSecret = "dev-only-chatel-auth-secret-change-me";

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

  return parsed.data;
}

export const env = loadEnv();
