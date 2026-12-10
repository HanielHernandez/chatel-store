import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { admin } from "better-auth/plugins";
import { env } from "../config/env.js";
import { db } from "../db/client.js";
import * as schema from "../db/schema/auth.js";
import { sendPasswordResetEmail } from "../services/email/password-reset.js";
import { guardRoleAssignment } from "./guard.js";
import {
  ac,
  adminRole,
  businessOwnerRole,
  customerRole,
  superAdminRole,
} from "./permissions.js";
import { ROLES } from "./roles.js";

export const auth = betterAuth({
  appName: "Chatel",
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.WEB_ORIGIN],
  telemetry: { enabled: false },
  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
    transaction: true,
  }),
  advanced: {
    database: {
      joins: true,
    },
  },
  emailAndPassword: {
    enabled: true,
    // Public sign-up creates customers only: the admin plugin marks `role` as
    // a server-only field and assigns `defaultRole` (CUSTOMER) below.
    disableSignUp: false,
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendPasswordResetEmail({ to: user.email, link: url });
    },
  },
  plugins: [
    admin({
      ac,
      roles: {
        SUPER_ADMIN: superAdminRole,
        ADMIN: adminRole,
        CUSTOMER: customerRole,
        BUSINESS_OWNER: businessOwnerRole,
      },
      defaultRole: ROLES.CUSTOMER,
      adminRoles: [ROLES.SUPER_ADMIN, ROLES.ADMIN],
    }),
  ],
  hooks: {
    before: guardRoleAssignment,
  },
});
