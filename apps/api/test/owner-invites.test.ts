import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError } from "../src/http/errors.ts";
import {
  createOwnerInviteToken,
  inviteLifetimeMs,
  readOwnerInviteToken,
} from "../src/modules/owner-invites/token.ts";

describe("owner invite tokens", () => {
  it("signs the invited email and expires after 24 hours", () => {
    const now = Date.parse("2026-11-26T12:00:00.000Z");
    const invite = createOwnerInviteToken(" Owner@Example.com ", now);

    assert.equal(
      readOwnerInviteToken(invite.token, now).email,
      "owner@example.com",
    );
    assert.equal(
      readOwnerInviteToken(invite.token, now + inviteLifetimeMs - 1).email,
      "owner@example.com",
    );

    assert.throws(
      () => readOwnerInviteToken(invite.token, now + inviteLifetimeMs),
      (error: unknown) =>
        error instanceof ApiError && error.code === "INVITE_EXPIRED",
    );
  });

  it("rejects a token whose signature does not match the email", () => {
    const invite = createOwnerInviteToken("owner@example.com");
    const [payload, signature] = invite.token.split(".");
    const changed = `${payload}.${signature.slice(0, -1)}${signature.endsWith("a") ? "b" : "a"}`;

    assert.throws(
      () => readOwnerInviteToken(changed),
      (error: unknown) =>
        error instanceof ApiError && error.code === "INVITE_INVALID",
    );
  });
});
