import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { eq, like } from "drizzle-orm";

process.env.NODE_ENV = "test";

const { app } = await import("../src/app.ts");
const { auth } = await import("../src/auth/auth.ts");
const { ROLES } = await import("../src/auth/roles.ts");
const { db, pool } = await import("../src/db/client.ts");
const { user } = await import("../src/db/schema/auth.ts");
const { files } = await import("../src/db/schema/files.ts");

const origin = "http://localhost:3001";
const password = "test-password-1";

const ready = await pool
  .query('select phone, address from "user" limit 1')
  .then(() => true)
  .catch(() => false);

describe("profile", {
  skip: ready ? false : "user contact columns missing",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const email = `perfil-${stamp}@chatel.test`;
  let userId = "";
  let cookie = "";

  before(async () => {
    const created = await auth.api.createUser({
      body: { email, password, name: "Perfil", role: ROLES.CUSTOMER },
    });
    userId = created.user.id;
    const signIn = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
    });
    cookie = signIn.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
  });

  after(async () => {
    await db.delete(files).where(like(files.key, `avatars/${stamp}%`));
    await db.delete(user).where(eq(user.id, userId));
  });

  const patch = (body: unknown) =>
    app.request("/api/me", {
      method: "PATCH",
      headers: { "content-type": "application/json", origin, cookie },
      body: JSON.stringify(body),
    });

  it("remembers the owner walkthrough once, keeping the first date", async () => {
    const before = await app.request("/api/me", {
      headers: { origin, cookie },
    });
    const initial = (await before.json()) as {
      data: { ownerTourSeenAt: string | null };
    };
    assert.equal(initial.data.ownerTourSeenAt, null);

    const mark = () =>
      app.request("/api/me/owner-tour", {
        method: "POST",
        headers: { origin, cookie },
      });
    const first = (await (await mark()).json()) as {
      data: { ownerTourSeenAt: string };
    };
    assert.ok(first.data.ownerTourSeenAt);
    const second = (await (await mark()).json()) as {
      data: { ownerTourSeenAt: string };
    };
    assert.equal(second.data.ownerTourSeenAt, first.data.ownerTourSeenAt);
    assert.equal(
      (await app.request("/api/me/owner-tour", { method: "POST" })).status,
      401,
    );
  });

  it("remembers the buyer walkthrough apart from the owner one", async () => {
    const mark = () =>
      app.request("/api/me/customer-tour", {
        method: "POST",
        headers: { origin, cookie },
      });
    const first = (await (await mark()).json()) as {
      data: { customerTourSeenAt: string };
    };
    assert.ok(first.data.customerTourSeenAt);
    const second = (await (await mark()).json()) as {
      data: { customerTourSeenAt: string };
    };
    assert.equal(second.data.customerTourSeenAt, first.data.customerTourSeenAt);
    assert.equal(
      (await app.request("/api/me/customer-tour", { method: "POST" })).status,
      401,
    );
  });

  it("requires signing in", async () => {
    assert.equal((await app.request("/api/me")).status, 401);
  });

  it("saves name, phone and address but never the email", async () => {
    const response = await patch({
      name: "  Ana Pérez ",
      phone: "8888 1234",
      address: "Managua, Altamira",
      email: "otro@chatel.test",
    });
    assert.equal(response.status, 200);
    const { data } = (await response.json()) as {
      data: { name: string; email: string; phone: string; address: string };
    };
    assert.equal(data.name, "Ana Pérez");
    assert.equal(data.phone, "8888 1234");
    assert.equal(data.address, "Managua, Altamira");
    assert.equal(data.email, email);

    const read = await app.request("/api/me", { headers: { origin, cookie } });
    const body = (await read.json()) as { data: { phone: string } };
    assert.equal(body.data.phone, "8888 1234");
  });

  it("sets, keeps and removes the picture", async () => {
    const base =
      process.env.R2_PUBLIC_URL?.replace(/\/$/, "") ??
      "https://cdn.chatel.test";
    const url = `${base}/avatars/${stamp}.png`;
    // Another user's picture, as the avatar upload recorded it.
    const theirs = `${base}/avatars/${stamp}-theirs.png`;
    const fileId = randomUUID();
    await db.insert(files).values([
      {
        id: fileId,
        key: `avatars/${stamp}.png`,
        url,
        kind: "avatar",
        contentType: "image/png",
        bytes: 1000,
        uploadedByUserId: userId,
      },
      {
        id: randomUUID(),
        key: `avatars/${stamp}-theirs.png`,
        url: theirs,
        kind: "avatar",
        contentType: "image/png",
        bytes: 1000,
        uploadedByUserId: null,
      },
    ]);
    const set = await patch({ name: "Ana", image: url });
    assert.equal(set.status, 200);
    const [saved] = await db
      .select({ imageFileId: user.imageFileId })
      .from(user)
      .where(eq(user.id, userId));
    assert.equal(saved?.imageFileId, fileId, "the picture points to its file");
    assert.equal(
      ((await set.json()) as { data: { image: string } }).data.image,
      url,
    );

    const kept = await patch({ name: "Ana" });
    assert.equal(
      ((await kept.json()) as { data: { image: string } }).data.image,
      url,
    );

    assert.equal(
      (await patch({ name: "Ana", image: "no-es-url" })).status,
      400,
    );
    if (process.env.R2_PUBLIC_URL) {
      assert.equal(
        (await patch({ name: "Ana", image: "https://evil.test/a.png" })).status,
        400,
      );
      assert.equal(
        (await patch({ name: "Ana", image: theirs })).status,
        400,
        "a picture someone else uploaded",
      );
    }

    const removed = await patch({ name: "Ana", image: null });
    assert.equal(
      ((await removed.json()) as { data: { image: null } }).data.image,
      null,
    );
  });

  it("clears optional fields and rejects bad input", async () => {
    const cleared = await patch({ name: "Ana", phone: "", address: "" });
    const { data } = (await cleared.json()) as {
      data: { phone: string | null; address: string | null };
    };
    assert.equal(data.phone, null);
    assert.equal(data.address, null);
    assert.equal((await patch({ name: "Ana", phone: "abc" })).status, 400);
    assert.equal((await patch({ name: " " })).status, 400);
  });
});
