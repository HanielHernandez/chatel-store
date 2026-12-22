import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { eq, inArray } from "drizzle-orm";

process.env.NODE_ENV = "test";

const { app } = await import("../src/app.ts");
const { auth } = await import("../src/auth/auth.ts");
const { mcpResource } = await import("../src/auth/mcp.ts");
const { ROLES } = await import("../src/auth/roles.ts");
const { db, pool } = await import("../src/db/client.ts");
const { user } = await import("../src/db/schema/auth.ts");
const { categories, stores } = await import("../src/db/schema/catalog.ts");
const { oauthClient, oauthConsent } = await import("../src/db/schema/oauth.ts");

const api = new URL(mcpResource).origin;
const redirectUri = "http://localhost:9999/callback";
const password = "test-password-1";

const ready = await pool
  .query('select 1 from "oauth_client" limit 1')
  .then(() => true)
  .catch(() => false);

type Json = Record<string, unknown>;

function callMcp(token: string | null, method: string, params: Json = {}) {
  return app.request(mcpResource, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
}

function postJson(path: string, body: Json, cookie = "") {
  return app.request(`${api}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: api, cookie },
    body: JSON.stringify(body),
  });
}

describe("mcp server", {
  skip: ready ? false : "database is not migrated",
}, () => {
  const stamp = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  const categoryId = randomUUID();
  const storeIds = { own: randomUUID(), other: randomUUID() };
  let clientId = "";
  let adminToken = "";

  async function createUser(name: string, role: string) {
    const email = `mcp-${name}-${stamp}@chatel.test`;
    const created = await auth.api.createUser({
      body: { email, password, name, role: role as never },
    });
    userIds.push(created.user.id);
    return { id: created.user.id, email };
  }

  /** What an assistant does: authorize, sign in, consent, get a token. */
  async function connect(email: string): Promise<string> {
    const verifier = randomBytes(32).toString("base64url");
    const query = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: "tiendas:leer offline_access",
      state: "state-1",
      resource: mcpResource,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
    });
    const authorize = await app.request(
      `${api}/api/auth/oauth2/authorize?${query}`,
      { headers: { accept: "text/html", "sec-fetch-mode": "navigate" } },
    );
    const login = new URL(authorize.headers.get("location") ?? "");
    assert.equal(login.pathname, "/login");

    const signIn = await postJson("/api/auth/sign-in/email", {
      email,
      password,
      oauth_query: login.search.slice(1),
    });
    const cookie = signIn.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
    const consentPage = new URL(((await signIn.json()) as { url: string }).url);
    assert.equal(consentPage.pathname, "/oauth/consent");

    const consent = await postJson(
      "/api/auth/oauth2/consent",
      { accept: true, oauth_query: consentPage.search.slice(1) },
      cookie,
    );
    const callback = new URL(((await consent.json()) as { url: string }).url);
    assert.equal(callback.searchParams.get("state"), "state-1");

    const token = await app.request(`${api}/api/auth/oauth2/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: callback.searchParams.get("code") ?? "",
        redirect_uri: redirectUri,
        client_id: clientId,
        code_verifier: verifier,
        resource: mcpResource,
      }).toString(),
    });
    assert.equal(token.status, 200);
    return ((await token.json()) as { access_token: string }).access_token;
  }

  async function storeIdsSeenWith(token: string): Promise<string[]> {
    const response = await callMcp(token, "tools/call", {
      name: "mis_tiendas",
      arguments: {},
    });
    assert.equal(response.status, 200);
    const text = await response.text();
    const data = text.match(/^data: (.*)$/m)?.[1] ?? text;
    const body = JSON.parse(data) as {
      result: { content: { text: string }[] };
    };
    const found = JSON.parse(body.result.content[0]?.text ?? "[]") as {
      id: string;
    }[];
    return found.map((store) => store.id);
  }

  before(async () => {
    const owner = await createUser("owner", ROLES.BUSINESS_OWNER);
    const other = await createUser("other", ROLES.BUSINESS_OWNER);
    await createUser("admin", ROLES.ADMIN);
    await db
      .insert(categories)
      .values({ id: categoryId, name: `MCP ${stamp}`, sortOrder: 0 });
    await db.insert(stores).values(
      [
        { id: storeIds.own, ownerUserId: owner.id },
        { id: storeIds.other, ownerUserId: other.id },
      ].map((store, index) => ({
        ...store,
        categoryId,
        name: `Tienda ${index}`,
        slug: `mcp-${index}-${stamp}`,
        email: `mcp-${index}-${stamp}@chatel.test`,
      })),
    );

    const registered = await postJson("/api/auth/oauth2/register", {
      client_name: "Asistente de prueba",
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      application_type: "native",
    });
    clientId = ((await registered.json()) as { client_id: string }).client_id;
    assert.ok(clientId);
  });

  after(async () => {
    await db.delete(stores).where(inArray(stores.id, Object.values(storeIds)));
    await db.delete(categories).where(eq(categories.id, categoryId));
    await db.delete(oauthClient).where(eq(oauthClient.clientId, clientId));
    await db.delete(user).where(inArray(user.id, userIds));
    await pool.end();
  });

  it("answers 401 with the address to sign in", async () => {
    const response = await callMcp(null, "tools/list");
    assert.equal(response.status, 401);
    const challenge = response.headers.get("www-authenticate") ?? "";
    const metadataUrl = challenge.match(/resource_metadata="([^"]+)"/)?.[1];
    const metadata = (await (await app.request(metadataUrl ?? "")).json()) as {
      resource: string;
      authorization_servers: string[];
    };
    assert.equal(metadata.resource, mcpResource);

    const issuer = new URL(metadata.authorization_servers[0] ?? "");
    const server = await app.request(
      `${issuer.origin}/.well-known/oauth-authorization-server${issuer.pathname}`,
    );
    assert.equal(server.status, 200);
  });

  it("refuses a made-up token", async () => {
    assert.equal((await callMcp("abc", "tools/list")).status, 401);
  });

  it("shows an owner only their stores", async () => {
    const token = await connect(`mcp-owner-${stamp}@chatel.test`);
    assert.deepEqual(await storeIdsSeenWith(token), [storeIds.own]);
  });

  it("gives an admin no access to other people's stores", async () => {
    adminToken = await connect(`mcp-admin-${stamp}@chatel.test`);
    assert.deepEqual(await storeIdsSeenWith(adminToken), []);
  });

  it("stops working once the assistant is disconnected", async () => {
    await db.delete(oauthConsent).where(eq(oauthConsent.clientId, clientId));
    assert.equal((await callMcp(adminToken, "tools/list")).status, 403);
  });
});
