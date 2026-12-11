import { randomUUID } from "node:crypto";
import { isNull } from "drizzle-orm";
import { auth } from "../auth/auth.js";
import { ROLES } from "../auth/roles.js";
import { env } from "../config/env.js";
import { db, pool } from "./client.js";
import { categories } from "./schema/catalog.js";

const storeCategories = [
  "Moda",
  "Belleza",
  "Hogar",
  "Papelería",
  "Alimentos",
  "Tecnología",
  "Servicios",
];

/** Adds the base store categories that are missing. Safe to run again. */
async function seedStoreCategories(): Promise<void> {
  const existing = await db
    .select({ name: categories.name })
    .from(categories)
    .where(isNull(categories.deletedAt));
  const taken = new Set(existing.map((row) => row.name.toLowerCase()));

  const missing = storeCategories
    .map((name, index) => ({ name, sortOrder: index }))
    .filter((item) => !taken.has(item.name.toLowerCase()));

  if (missing.length === 0) {
    console.log("Store categories already exist");
    return;
  }

  await db
    .insert(categories)
    .values(missing.map((item) => ({ id: randomUUID(), ...item })));
  console.log(
    `Created store categories: ${missing.map((item) => item.name).join(", ")}`,
  );
}

async function seedSuperAdmin(): Promise<void> {
  const context = await auth.$context;
  const existing = await context.internalAdapter.findUserByEmail(
    env.SUPER_ADMIN_EMAIL,
  );

  if (existing) {
    console.log(`Super admin already exists: ${env.SUPER_ADMIN_EMAIL}`);
    return;
  }

  const created = await auth.api.createUser({
    body: {
      email: env.SUPER_ADMIN_EMAIL,
      password: env.SUPER_ADMIN_PASSWORD,
      name: env.SUPER_ADMIN_NAME,
      role: ROLES.SUPER_ADMIN,
    },
  });

  await context.internalAdapter.updateUser(created.user.id, {
    emailVerified: true,
  });

  console.log(`Created super admin ${env.SUPER_ADMIN_EMAIL}`);
}

try {
  await seedSuperAdmin();
  await seedStoreCategories();
} finally {
  await pool.end();
}
