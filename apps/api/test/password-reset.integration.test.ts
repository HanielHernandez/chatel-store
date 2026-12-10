import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { and, eq, like } from "drizzle-orm";

process.env.NODE_ENV = "test";

const { app } = await import("../src/app.ts");
const { auth } = await import("../src/auth/auth.ts");
const { ROLES } = await import("../src/auth/roles.ts");
const { db, pool } = await import("../src/db/client.ts");
const { user, verification } = await import("../src/db/schema/auth.ts");

const origin = "http://localhost:3001";
const webOrigin = "http://localhost:3000";
const oldPassword = "old-password-1";
const newPassword = "new-password-1";

async function databaseReady(): Promise<boolean> {
  try {
    await pool.query('select 1 from "verification" limit 1');
    return true;
  } catch {
    return false;
  }
}

const ready = await databaseReady();

function post(path: string, body: unknown): Promise<Response> {
  return app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify(body),
  });
}

describe("password reset", {
  skip: ready ? false : "auth tables are not migrated",
}, () => {
  const email = `reset-${Date.now()}@chatel.test`;

  after(async () => {
    await db.delete(user).where(eq(user.email, email));
  });

  it("answers the same way for an unknown email", async () => {
    const response = await post("/api/auth/request-password-reset", {
      email: `missing-${Date.now()}@chatel.test`,
      redirectTo: `${webOrigin}/reset-password`,
    });
    assert.equal(response.status, 200);
  });

  it("rejects an invalid token", async () => {
    const response = await post("/api/auth/reset-password", {
      token: "not-a-real-token",
      newPassword,
    });
    assert.equal(response.status, 400);
  });

  it("resets the password once with a valid token", async () => {
    const created = await auth.api.createUser({
      body: {
        email,
        password: oldPassword,
        name: "Reset Test",
        role: ROLES.CUSTOMER,
      },
    });

    const requested = await post("/api/auth/request-password-reset", {
      email,
      redirectTo: `${webOrigin}/reset-password`,
    });
    assert.equal(requested.status, 200);

    const [row] = await db
      .select({ identifier: verification.identifier })
      .from(verification)
      .where(
        and(
          eq(verification.value, created.user.id),
          like(verification.identifier, "reset-password:%"),
        ),
      );
    assert.ok(row);
    const token = row.identifier.slice("reset-password:".length);

    const callback = await app.request(
      `/api/auth/reset-password/${token}?callbackURL=${encodeURIComponent(`${webOrigin}/reset-password`)}`,
    );
    assert.equal(callback.status, 302);
    assert.equal(
      callback.headers.get("location"),
      `${webOrigin}/reset-password?token=${token}`,
    );

    const reset = await post("/api/auth/reset-password", {
      token,
      newPassword,
    });
    assert.equal(reset.status, 200);

    const reused = await post("/api/auth/reset-password", {
      token,
      newPassword: "another-password-1",
    });
    assert.equal(reused.status, 400);

    const oldSignIn = await post("/api/auth/sign-in/email", {
      email,
      password: oldPassword,
    });
    assert.equal(oldSignIn.status, 401);

    const newSignIn = await post("/api/auth/sign-in/email", {
      email,
      password: newPassword,
    });
    assert.equal(newSignIn.status, 200);
  });
});
