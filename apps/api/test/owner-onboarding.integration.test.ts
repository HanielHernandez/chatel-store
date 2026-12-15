import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { eq, inArray } from "drizzle-orm";

process.env.NODE_ENV = "test";

const { app } = await import("../src/app.ts");
const { auth } = await import("../src/auth/auth.ts");
const { ROLES } = await import("../src/auth/roles.ts");
const { db, pool } = await import("../src/db/client.ts");
const { user } = await import("../src/db/schema/auth.ts");
const { categories, stores } = await import("../src/db/schema/catalog.ts");
const { ownerInvitations, ownerSubscriptions } = await import(
  "../src/db/schema/plans.ts"
);
const { createOwnerInviteToken } = await import(
  "../src/modules/owner-invites/token.ts"
);

const password = "test-password-1";
const origin = "http://localhost:3001";
const stamp = Date.now();
const superEmail = `invite-super-${stamp}@chatel.test`;
const ownerEmail = `owner-${stamp}@example.com`;
const invitedEmail = `invited-${stamp}@example.com`;
const pendingEmail = `pending-${stamp}@example.com`;
const resendEmail = `resend-${stamp}@example.com`;
const emails = [superEmail, ownerEmail, invitedEmail];
const categoryIds: string[] = [];

async function databaseReady(): Promise<boolean> {
  try {
    await pool.query('select 1 from "user" limit 1');
    await pool.query('select 1 from "category" limit 1');
    await pool.query('select 1 from "store" limit 1');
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

function send(
  path: string,
  method: string,
  cookie?: string,
  body?: unknown,
): Promise<Response> {
  const headers: Record<string, string> = { origin };
  if (body !== undefined) {
    headers["content-type"] = "application/json";
  }
  if (cookie) {
    headers.cookie = cookie;
  }

  return app.request(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function signIn(email: string): Promise<string> {
  const response = await send("/api/auth/sign-in/email", "POST", undefined, {
    email,
    password,
  });
  assert.equal(response.status, 200);
  return sessionCookie(response);
}

describe("owner onboarding", {
  concurrency: 1,
  skip: ready ? false : "catalog tables are not migrated",
}, () => {
  let superCookie = "";

  before(async () => {
    await auth.api.createUser({
      body: {
        email: superEmail,
        password,
        name: "Invite Super",
        role: ROLES.SUPER_ADMIN,
      },
    });
    superCookie = await signIn(superEmail);
  });

  after(async () => {
    const owners = await db
      .select({ id: user.id })
      .from(user)
      .where(inArray(user.email, emails));
    const ids = owners.map((owner) => owner.id);
    if (ids.length > 0) {
      await db.delete(stores).where(inArray(stores.ownerUserId, ids));
    }
    if (categoryIds.length > 0) {
      await db.delete(categories).where(inArray(categories.id, categoryIds));
    }
    await db
      .delete(ownerInvitations)
      .where(
        inArray(ownerInvitations.email, [
          pendingEmail,
          invitedEmail,
          resendEmail,
        ]),
      );
    if (emails.length > 0) {
      await db.delete(user).where(inArray(user.email, emails));
    }
  });

  it("keeps invites behind an admin and creates the owner from the email token", async () => {
    const anonymous = await send("/api/owner-invites", "POST", undefined, {
      email: ownerEmail,
    });
    assert.equal(anonymous.status, 401);

    const withoutReceipt = await send(
      "/api/owner-invites",
      "POST",
      superCookie,
      {
        email: pendingEmail,
        planId: "pro",
      },
    );
    assert.equal(withoutReceipt.status, 400);

    const unknownPlan = await send("/api/owner-invites", "POST", superCookie, {
      email: pendingEmail,
      planId: "no-such-plan",
      paymentReference: "TRF-1",
    });
    assert.equal(unknownPlan.status, 400);

    const invited = await send("/api/owner-invites", "POST", superCookie, {
      email: pendingEmail,
      planId: "pro",
      paymentReference: " TRF-0042 ",
    });
    assert.equal(invited.status, 201);
    assert.equal(
      ((await invited.json()) as { data: { email: string } }).data.email,
      pendingEmail,
    );

    const listed = await send(
      `/api/owner-invites?q=${encodeURIComponent(pendingEmail)}`,
      "GET",
      superCookie,
    );
    assert.equal(listed.status, 200);
    const listedItems = (
      (await listed.json()) as {
        data: {
          items: {
            email: string;
            plan: { id: string; name: string };
            price: number;
            paymentReference: string;
            status: string;
          }[];
        };
      }
    ).data.items;
    assert.equal(listedItems.length, 1);
    assert.equal(listedItems[0]?.plan.id, "pro");
    assert.equal(listedItems[0]?.plan.name, "Pro");
    assert.equal(listedItems[0]?.price, 150);
    assert.equal(listedItems[0]?.paymentReference, "TRF-0042");
    assert.equal(listedItems[0]?.status, "PENDING");

    const invite = createOwnerInviteToken(ownerEmail);
    const accepted = await send(
      "/api/owner-invites/accept",
      "POST",
      undefined,
      {
        token: invite.token,
        password,
        passwordConfirmation: password,
        acceptTerms: true,
      },
    );
    assert.equal(accepted.status, 201);
    const acceptedBody = (await accepted.json()) as {
      data: { email: string };
    };
    assert.equal(acceptedBody.data.email, ownerEmail);
    assert.equal("password" in acceptedBody.data, false);

    const [account] = await db
      .select({ id: user.id, role: user.role })
      .from(user)
      .where(eq(user.email, ownerEmail))
      .limit(1);
    assert.ok(account);
    assert.equal(account.role, ROLES.BUSINESS_OWNER);

    const ownerCookie = await signIn(ownerEmail);
    const category = await send("/api/categories", "POST", superCookie, {
      name: `Invitados ${stamp}`,
    });
    assert.equal(category.status, 201);
    const categoryId = ((await category.json()) as { data: { id: string } })
      .data.id;
    categoryIds.push(categoryId);

    const store = await send("/api/stores/onboarding", "POST", ownerCookie, {
      name: `Tienda invitada ${stamp}`,
      description: "Creada desde la invitación.",
      categoryId,
      address: "Altamira, Managua",
      latitude: 12.13,
      longitude: -86.27,
    });
    assert.equal(store.status, 201);
    const created = (
      (await store.json()) as {
        data: {
          id: string;
          email: string;
          ownerUserId: string;
          status: string;
          description: string;
          latitude: number;
          longitude: number;
        };
      }
    ).data;
    assert.equal(created.email, ownerEmail);
    assert.equal(created.ownerUserId, account.id);
    assert.equal(created.status, "DRAFT");
    assert.equal(created.description, "Creada desde la invitación.");
    assert.ok(Math.abs(created.latitude - 12.13) < 0.000001);
    assert.ok(Math.abs(created.longitude + 86.27) < 0.000001);

    const mine = await send("/api/stores/mine", "GET", ownerCookie);
    assert.equal(mine.status, 200);
    const mineItems = ((await mine.json()) as { data: { id: string }[] }).data;
    assert.deepEqual(
      mineItems.map((item) => item.id),
      [created.id],
    );

    const hiddenFromAdmin = await send("/api/stores/mine", "GET", superCookie);
    assert.equal(hiddenFromAdmin.status, 200);
    const adminItems = (
      (await hiddenFromAdmin.json()) as { data: { id: string }[] }
    ).data;
    assert.equal(
      adminItems.some((item) => item.id === created.id),
      false,
    );

    const anonymousMine = await send("/api/stores/mine", "GET");
    assert.equal(anonymousMine.status, 401);

    const renamed = await send(
      `/api/stores/${created.id}`,
      "PATCH",
      ownerCookie,
      { name: `Tienda invitada ${stamp} editada` },
    );
    assert.equal(renamed.status, 200);
    const renamedStore = (
      (await renamed.json()) as {
        data: { name: string; latitude: number; longitude: number };
      }
    ).data;
    assert.equal(renamedStore.name, `Tienda invitada ${stamp} editada`);
    assert.ok(Math.abs(renamedStore.latitude - 12.13) < 0.000001);
    assert.ok(Math.abs(renamedStore.longitude + 86.27) < 0.000001);

    const anonymousUpdate = await send(
      `/api/stores/${created.id}`,
      "PATCH",
      undefined,
      { latitude: 13, longitude: -86 },
    );
    assert.equal(anonymousUpdate.status, 401);

    const blocked = await send("/api/stores/onboarding", "POST", ownerCookie, {
      name: `Fuera ${stamp}`,
      description: "Coordenada inválida.",
      categoryId,
      latitude: 12.13,
      longitude: 200,
    });
    assert.equal(blocked.status, 400);

    const second = await send("/api/stores/onboarding", "POST", ownerCookie, {
      name: `Segunda ${stamp}`,
      description: "Ya tiene una tienda.",
      categoryId,
    });
    assert.equal(second.status, 409);
  });

  it("gives admins the invitation link and resends it with a new expiry", async () => {
    const invited = await send("/api/owner-invites", "POST", superCookie, {
      email: resendEmail,
      planId: "pro",
      paymentReference: "TRF-RESEND",
    });
    assert.equal(invited.status, 201);
    const created = (
      (await invited.json()) as {
        data: { id: string; link: string; expiresAt: string };
      }
    ).data;
    assert.match(created.link, /\/onboarding\?token=/);

    const anonymous = await send(
      `/api/owner-invites/${created.id}/link`,
      "GET",
    );
    assert.equal(anonymous.status, 401);

    const linked = await send(
      `/api/owner-invites/${created.id}/link`,
      "GET",
      superCookie,
    );
    assert.equal(linked.status, 200);
    const linkBody = (
      (await linked.json()) as { data: { link: string; expiresAt: string } }
    ).data;
    // The same link the email carried.
    assert.equal(linkBody.link, created.link);
    assert.equal(linkBody.expiresAt, created.expiresAt);

    // Expired: no link to copy, but it can be resent.
    await db
      .update(ownerInvitations)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(ownerInvitations.id, created.id));
    const expiredLink = await send(
      `/api/owner-invites/${created.id}/link`,
      "GET",
      superCookie,
    );
    assert.equal(expiredLink.status, 409);

    const resent = await send(
      `/api/owner-invites/${created.id}/resend`,
      "POST",
      superCookie,
    );
    assert.equal(resent.status, 200);
    const resentBody = (
      (await resent.json()) as {
        data: { id: string; link: string; expiresAt: string };
      }
    ).data;
    assert.equal(resentBody.id, created.id);
    assert.ok(Date.parse(resentBody.expiresAt) > Date.now());
    const token = new URL(resentBody.link).searchParams.get("token") ?? "";
    const preview = await send(
      `/api/owner-invites/preview?token=${encodeURIComponent(token)}`,
      "GET",
    );
    assert.equal(preview.status, 200);

    const listed = await send(
      `/api/owner-invites?q=${encodeURIComponent(resendEmail)}`,
      "GET",
      superCookie,
    );
    const item = (
      (await listed.json()) as { data: { items: { status: string }[] } }
    ).data.items[0];
    assert.equal(item?.status, "PENDING");

    const unknown = await send(
      `/api/owner-invites/${crypto.randomUUID()}/resend`,
      "POST",
      superCookie,
    );
    assert.equal(unknown.status, 404);
  });

  it("gives the invited owner the invitation's plan, once", async () => {
    const invited = await send("/api/owner-invites", "POST", superCookie, {
      email: invitedEmail,
      planId: "pro",
      paymentReference: "TRF-7",
    });
    assert.equal(invited.status, 201);
    const { id } = ((await invited.json()) as { data: { id: string } }).data;

    const ownerCookie = await signIn(ownerEmail);
    const forbidden = await send("/api/owner-invites", "GET", ownerCookie);
    assert.equal(forbidden.status, 403);

    const { token } = createOwnerInviteToken(invitedEmail, Date.now(), id);
    const accepted = await send(
      "/api/owner-invites/accept",
      "POST",
      undefined,
      {
        token,
        password,
        passwordConfirmation: password,
        acceptTerms: true,
      },
    );
    assert.equal(accepted.status, 201);
    const userId = ((await accepted.json()) as { data: { id: string } }).data
      .id;

    const [subscription] = await db
      .select()
      .from(ownerSubscriptions)
      .where(eq(ownerSubscriptions.userId, userId));
    assert.equal(subscription?.planId, "pro");
    assert.equal(subscription?.price, 150);
    assert.equal(subscription?.paymentReference, "TRF-7");

    const [invitation] = await db
      .select()
      .from(ownerInvitations)
      .where(eq(ownerInvitations.id, id));
    assert.equal(invitation?.status, "ACCEPTED");
    assert.equal(invitation?.acceptedUserId, userId);

    const preview = await send(
      `/api/owner-invites/preview?token=${encodeURIComponent(token)}`,
      "GET",
    );
    assert.equal(preview.status, 409);
  });
});
