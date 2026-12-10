import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "../config/env.js";
import * as authSchema from "./schema/auth.js";
import * as catalogSchema from "./schema/catalog.js";
import * as importSchema from "./schema/imports.js";

const schema = { ...authSchema, ...catalogSchema, ...importSchema };

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  allowExitOnIdle: true,
});

export const db = drizzle({ client: pool, schema });
