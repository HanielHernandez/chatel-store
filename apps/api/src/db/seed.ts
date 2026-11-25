import { auth } from "../auth/auth.js";
import { ROLES } from "../auth/roles.js";
import { env } from "../config/env.js";
import { pool } from "./client.js";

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
} finally {
  await pool.end();
}
