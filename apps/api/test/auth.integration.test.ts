import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { inArray } from "drizzle-orm";

process.env.NODE_ENV = "test";

const { app } = await import("../src/app.ts");
const { auth } = await import("../src/auth/auth.ts");
const { ROLES } = await import("../src/auth/roles.ts");
const { db, pool } = await import("../src/db/client.ts");
const { user } = await import("../src/db/schema/auth.ts");

const password = "test-password-1";
const origin = "http://localhost:3001";
const createdEmails: string[] = [];

async function databaseReady(): Promise<boolean> {
  try {
    await pool.query('select 1 from "user" limit 1');
    return true;
  } catch {
    return false;
  }
}

const ready = await databaseReady();

function sessionCookie(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

async function signIn(email: string): Promise<string> {
  const response = await app.request("/api/auth/sign-in/email", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin,
    },
    body: JSON.stringify({ email, password }),
  });

  assert.equal(response.status, 200);
  const cookie = sessionCookie(response);
  assert.ok(cookie.length > 0);
  return cookie;
}

async function createAccount(
  cookie: string,
  role: string,
  email: string,
): Promise<Response> {
  createdEmails.push(email);
  return app.request("/api/auth/admin/create-user", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin,
      cookie,
    },
    body: JSON.stringify({
      email,
      password,
      name: role,
      role,
    }),
  });
}

describe("authentication", {
  skip: ready ? false : "auth tables are not migrated",
}, () => {
  const stamp = Date.now();
  const superAdminEmail = `super-${stamp}@chatel.test`;

  after(async () => {
    if (createdEmails.length === 0) {
      return;
    }

    await db.delete(user).where(inArray(user.email, createdEmails));
  });

  it("disables public sign-up and enforces who can create each role", async () => {
    const signUp = await app.request("/api/auth/sign-up/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin,
      },
      body: JSON.stringify({
        email: `public-${stamp}@chatel.test`,
        password,
        name: "Public",
      }),
    });
    assert.equal(signUp.status, 400);

    createdEmails.push(superAdminEmail);
    await auth.api.createUser({
      body: {
        email: superAdminEmail,
        password,
        name: "Test Super Admin",
        role: ROLES.SUPER_ADMIN,
      },
    });

    const superAdminCookie = await signIn(superAdminEmail);
    const adminEmail = `admin-${stamp}@chatel.test`;
    const createdAdmin = await createAccount(
      superAdminCookie,
      ROLES.ADMIN,
      adminEmail,
    );
    assert.equal(createdAdmin.status, 200);

    const blockedSuperAdmin = await createAccount(
      superAdminCookie,
      ROLES.SUPER_ADMIN,
      `blocked-super-${stamp}@chatel.test`,
    );
    assert.equal(blockedSuperAdmin.status, 403);

    const adminCookie = await signIn(adminEmail);
    const blockedAdmin = await createAccount(
      adminCookie,
      ROLES.ADMIN,
      `blocked-admin-${stamp}@chatel.test`,
    );
    assert.equal(blockedAdmin.status, 403);

    const customer = await createAccount(
      adminCookie,
      ROLES.CUSTOMER,
      `customer-${stamp}@chatel.test`,
    );
    assert.equal(customer.status, 200);

    const businessOwner = await createAccount(
      adminCookie,
      ROLES.BUSINESS_OWNER,
      `business-${stamp}@chatel.test`,
    );
    assert.equal(businessOwner.status, 200);
  });
});
