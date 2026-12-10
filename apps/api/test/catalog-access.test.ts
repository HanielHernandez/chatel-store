import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canAssignRole, ROLES } from "../src/auth/roles.ts";
import { listQuerySchema } from "../src/http/list-query.ts";
import {
  canAssignStoreOwner,
  canCreateStore,
  canManageStore,
} from "../src/modules/stores/access.ts";

describe("store access", () => {
  it("lets an admin, super admin, or business owner create a store", () => {
    const owner = { id: "owner", role: ROLES.BUSINESS_OWNER };

    assert.equal(canCreateStore({ id: "admin", role: ROLES.ADMIN }), true);
    assert.equal(
      canCreateStore({ id: "super", role: ROLES.SUPER_ADMIN }),
      true,
    );
    assert.equal(canCreateStore(owner), true);
    assert.equal(
      canCreateStore({ id: "customer", role: ROLES.CUSTOMER }),
      false,
    );
    assert.equal(
      canCreateStore({ id: "owner", role: "CUSTOMER,BUSINESS_OWNER" }),
      true,
    );
  });

  it("lets an admin or the owning user change a store", () => {
    assert.equal(
      canManageStore({ id: "owner", role: ROLES.CUSTOMER }, "owner"),
      true,
    );
    assert.equal(
      canManageStore({ id: "other", role: ROLES.BUSINESS_OWNER }, "owner"),
      false,
    );
    assert.equal(
      canManageStore({ id: "admin", role: ROLES.ADMIN }, "owner"),
      true,
    );
    assert.equal(
      canAssignStoreOwner({ id: "admin", role: ROLES.SUPER_ADMIN }),
      true,
    );
    assert.equal(
      canAssignStoreOwner({ id: "owner", role: ROLES.BUSINESS_OWNER }),
      false,
    );
    assert.equal(canAssignRole([ROLES.CUSTOMER], ROLES.ADMIN), false);
  });
});

describe("list query", () => {
  it("defaults to the first page sorted by order", () => {
    assert.deepEqual(listQuerySchema.parse({}), {
      page: 1,
      pageSize: 20,
      sort: "order",
      order: "asc",
    });
  });

  it("reads page, page size, sort, and direction", () => {
    assert.deepEqual(
      listQuerySchema.parse({
        page: "2",
        pageSize: "5",
        sort: "name",
        order: "desc",
      }),
      {
        page: 2,
        pageSize: 5,
        sort: "name",
        order: "desc",
      },
    );
  });

  it("rejects a page size above 100", () => {
    assert.equal(listQuerySchema.safeParse({ pageSize: "101" }).success, false);
  });
});
