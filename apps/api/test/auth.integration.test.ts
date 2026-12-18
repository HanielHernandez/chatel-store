import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { eq, inArray } from "drizzle-orm";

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

  async function publicSignUp(body: Record<string, unknown>) {
    return app.request("/api/auth/sign-up/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin,
      },
      body: JSON.stringify(body),
    });
  }

  async function storedRole(email: string): Promise<string | null> {
    const [row] = await db
      .select({ role: user.role })
      .from(user)
      .where(eq(user.email, email));
    return row?.role ?? null;
  }

  async function storedTermsAcceptedAt(email: string): Promise<Date | null> {
    const [row] = await db
      .select({ termsAcceptedAt: user.termsAcceptedAt })
      .from(user)
      .where(eq(user.email, email));
    return row?.termsAcceptedAt ?? null;
  }

  it("lets anyone sign up as a customer and signs them in", async () => {
    const email = `public-${stamp}@chatel.test`;
    createdEmails.push(email);

    const before = Date.now();
    const signUp = await publicSignUp({
      email,
      password,
      name: "Public",
      acceptTerms: true,
    });
    assert.equal(signUp.status, 200);
    assert.ok(sessionCookie(signUp).length > 0);
    assert.equal(await storedRole(email), ROLES.CUSTOMER);
    const acceptedAt = await storedTermsAcceptedAt(email);
    assert.ok(acceptedAt);
    assert.ok(acceptedAt.getTime() >= before - 5_000);
  });

  it("refuses public sign-up without accepting the terms", async () => {
    for (const acceptTerms of [undefined, false, "true"]) {
      const email = `no-terms-${String(acceptTerms)}-${stamp}@chatel.test`;
      createdEmails.push(email);

      const signUp = await publicSignUp({
        email,
        password,
        name: "No terms",
        acceptTerms,
      });
      assert.equal(signUp.status, 400);
      const body = (await signUp.json()) as { code?: string };
      assert.equal(body.code, "TERMS_NOT_ACCEPTED");
      assert.equal(await storedRole(email), null);
    }
  });

  it("ignores a terms date sent by the client", async () => {
    const email = `forged-terms-${stamp}@chatel.test`;
    createdEmails.push(email);

    const signUp = await publicSignUp({
      email,
      password,
      name: "Forged",
      acceptTerms: true,
      termsAcceptedAt: "2000-01-01T00:00:00.000Z",
    });
    const acceptedAt = await storedTermsAcceptedAt(email);
    if (signUp.status === 200) {
      assert.ok(acceptedAt);
      assert.ok(acceptedAt.getUTCFullYear() > 2000);
    } else {
      assert.equal(acceptedAt, null);
    }
  });

  it("never lets public sign-up choose a role", async () => {
    for (const role of [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.BUSINESS_OWNER]) {
      const email = `escalate-${role.toLowerCase()}-${stamp}@chatel.test`;
      createdEmails.push(email);

      const signUp = await publicSignUp({
        email,
        password,
        name: "Escalate",
        role,
        acceptTerms: true,
      });
      assert.equal(signUp.status, 400);
      assert.equal(await storedRole(email), null);
    }
  });

  it("enforces who can create each role", async () => {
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
