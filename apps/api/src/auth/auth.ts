import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { mcp } from "@better-auth/mcp";
import { betterAuth } from "better-auth";
import { admin, jwt } from "better-auth/plugins";
import { env } from "../config/env.js";
import { db } from "../db/client.js";
import * as authSchema from "../db/schema/auth.js";
import * as oauthSchema from "../db/schema/oauth.js";
import { sendPasswordResetEmail } from "../services/email/password-reset.js";
import { guardAuthRequests } from "./guard.js";
import { allowOpenRegistration, mcpResource, mcpScopes } from "./mcp.js";
import {
  ac,
  adminRole,
  businessOwnerRole,
  customerRole,
  superAdminRole,
} from "./permissions.js";
import { ROLES } from "./roles.js";
import { signUpPath } from "./terms.js";

export const auth = betterAuth({
  appName: "Chatel",
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.WEB_ORIGIN],
  telemetry: { enabled: false },
  // Clients get tokens from /oauth2/token; this one belongs to jwt().
  disabledPaths: ["/token"],
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { ...authSchema, ...oauthSchema },
    transaction: true,
  }),
  user: {
    additionalFields: {
      // Set by the server only: on public sign-up (below) and when an owner
      // accepts an invitation. Clients cannot write it.
      termsAcceptedAt: {
        type: "date",
        required: false,
        input: false,
        returned: false,
      },
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user, ctx) => {
          if (ctx?.path !== signUpPath) {
            return;
          }
          // requireTermsOnSignUp already refused sign-ups without consent.
          return { data: { ...user, termsAcceptedAt: new Date() } };
        },
      },
    },
  },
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
    // Signs the access tokens of the MCP server.
    jwt({ disableSettingJwtHeader: true }),
    // The OAuth server that assistants (Claude, ChatGPT) sign in through.
    mcp({
      resource: mcpResource,
      loginPage: `${env.WEB_ORIGIN}/login`,
      consentPage: `${env.WEB_ORIGIN}/oauth/consent`,
      scopes: ["openid", "offline_access", ...mcpScopes],
      accessTokenExpiresIn: 15 * 60,
      allowDynamicClientRegistration: allowOpenRegistration,
      allowUnauthenticatedClientRegistration: allowOpenRegistration,
    }),
  ],
  hooks: {
    before: guardAuthRequests,
  },
});
