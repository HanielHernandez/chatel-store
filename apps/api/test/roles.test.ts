import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canAssignRole, canManageAccount, ROLES } from "../src/auth/roles.ts";

describe("role assignment", () => {
  it("lets a super admin create admins, customers, and business owners", () => {
    const actor = [ROLES.SUPER_ADMIN];

    assert.equal(canAssignRole(actor, ROLES.ADMIN), true);
    assert.equal(canAssignRole(actor, ROLES.CUSTOMER), true);
    assert.equal(canAssignRole(actor, ROLES.BUSINESS_OWNER), true);
  });

  it("keeps super admin creation on the database seed", () => {
    assert.equal(canAssignRole([ROLES.SUPER_ADMIN], ROLES.SUPER_ADMIN), false);
    assert.equal(canAssignRole([ROLES.ADMIN], ROLES.SUPER_ADMIN), false);
  });

  it("lets an admin create customers and business owners only", () => {
    const actor = [ROLES.ADMIN];

    assert.equal(canAssignRole(actor, ROLES.CUSTOMER), true);
    assert.equal(canAssignRole(actor, ROLES.BUSINESS_OWNER), true);
    assert.equal(canAssignRole(actor, ROLES.ADMIN), false);
    assert.equal(canAssignRole(actor, ROLES.SUPER_ADMIN), false);
  });

  it("does not let customers or business owners create accounts", () => {
    for (const actor of [ROLES.CUSTOMER, ROLES.BUSINESS_OWNER]) {
      for (const target of Object.values(ROLES)) {
        assert.equal(canAssignRole([actor], target), false);
      }
    }
  });

  it("rejects an unknown role", () => {
    assert.equal(canAssignRole([ROLES.SUPER_ADMIN], "owner"), false);
  });
});

describe("super admin account protection", () => {
  it("lets only a super admin manage a super admin account", () => {
    assert.equal(
      canManageAccount([ROLES.SUPER_ADMIN], [ROLES.SUPER_ADMIN]),
      true,
    );
    assert.equal(canManageAccount([ROLES.ADMIN], [ROLES.SUPER_ADMIN]), false);
    assert.equal(canManageAccount([ROLES.ADMIN], [ROLES.CUSTOMER]), true);
  });
});
