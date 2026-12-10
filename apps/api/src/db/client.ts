import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "../config/env.js";
import * as authSchema from "./schema/auth.js";
import * as catalogSchema from "./schema/catalog.js";

const schema = { ...authSchema, ...catalogSchema };

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  allowExitOnIdle: true,
});

export const db = drizzle({ client: pool, schema });
