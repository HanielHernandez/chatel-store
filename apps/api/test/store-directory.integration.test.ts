import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { eq, inArray } from "drizzle-orm";

process.env.NODE_ENV = "test";

const { app } = await import("../src/app.ts");
const { auth } = await import("../src/auth/auth.ts");
const { ROLES } = await import("../src/auth/roles.ts");
const { db, pool } = await import("../src/db/client.ts");
const { user } = await import("../src/db/schema/auth.ts");
const { categories, stores } = await import("../src/db/schema/catalog.ts");

const ready = await pool
  .query('select city from "store" limit 1')
  .then(() => true)
  .catch(() => false);

type DirectoryData = {
  items: {
    id: string;
    name: string;
    city: string | null;
    category: { id: string; name: string };
    distanceKm: number | null;
  }[];
  page: number;
  pageSize: number;
  total: number;
  cities: { name: string; storeCount: number }[];
};

async function directory(query: string): Promise<DirectoryData> {
  const response = await app.request(`/api/stores/directory?${query}`);
  assert.equal(response.status, 200);
  return ((await response.json()) as { data: DirectoryData }).data;
}

describe("store directory", { skip: ready ? false : "not migrated" }, () => {
  const stamp = randomUUID().slice(0, 8);
  const categoryId = randomUUID();
  const otherCategoryId = randomUUID();
  // Unique city names, so other tests' stores never get counted.
  const city = `Ciudad ${stamp}`;
  const otherCity = `Pueblo ${stamp}`;
  const ids = {
    cafe: randomUUID(),
    shoes: randomUUID(),
    elsewhere: randomUUID(),
    draft: randomUUID(),
    suspended: randomUUID(),
    deleted: randomUUID(),
  };
  let ownerId = "";

  before(async () => {
    const owner = await auth.api.createUser({
      body: {
        email: `dir-${stamp}@chatel.test`,
        password: "test-password-1",
        name: "Owner",
        role: ROLES.BUSINESS_OWNER,
      },
    });
    ownerId = owner.user.id;
    await db.insert(categories).values([
      { id: categoryId, name: `Dir ${stamp}` },
      { id: otherCategoryId, name: `Dir otra ${stamp}` },
    ]);
    const store = (
      id: string,
      name: string,
      storeCity: string | null,
      status: "ACTIVE" | "DRAFT" | "SUSPENDED" = "ACTIVE",
      category = categoryId,
    ) => ({
      id,
      name: `${name} ${stamp}`,
      slug: `${name.toLowerCase().replace(/[^a-z]+/g, "-")}-${stamp}`,
      email: `${id}@chatel.test`,
      city: storeCity,
      categoryId: category,
      ownerUserId: ownerId,
      status,
    });
    await db.insert(stores).values([
      // Central Managua, and Masaya about 25 km away; the rest have no point.
      {
        ...store(ids.cafe, "Café Pinolero", city),
        latitude: 12.1364,
        longitude: -86.2514,
      },
      {
        ...store(
          ids.shoes,
          "Zapatos",
          city.toLowerCase(),
          "ACTIVE",
          otherCategoryId,
        ),
        latitude: 11.9744,
        longitude: -86.0942,
      },
      store(ids.elsewhere, "Ferretería", otherCity),
      store(ids.draft, "Borrador", city, "DRAFT"),
      store(ids.suspended, "Suspendida", city, "SUSPENDED"),
      { ...store(ids.deleted, "Borrada", city), deletedAt: new Date() },
    ]);
  });

  after(async () => {
    await db.delete(stores).where(inArray(stores.id, Object.values(ids)));
    await db
      .delete(categories)
      .where(inArray(categories.id, [categoryId, otherCategoryId]));
    await db.delete(user).where(eq(user.id, ownerId));
  });

  it("lists only active stores of a city, ignoring case", async () => {
    const data = await directory(
      `city=${encodeURIComponent(city.toUpperCase())}`,
    );
    assert.deepEqual(
      data.items.map((item) => item.id).sort(),
      [ids.cafe, ids.shoes].sort(),
    );
    assert.equal(data.total, 2);
    const cafe = data.items.find((item) => item.id === ids.cafe);
    assert.equal(cafe?.city, city);
    assert.equal(cafe?.category.id, categoryId);
    // Only what the card shows: no owner or contact data.
    assert.equal("email" in (cafe ?? {}), false);
    assert.equal("ownerUserId" in (cafe ?? {}), false);
  });

  it("counts cities by their active stores, merging spellings", async () => {
    const data = await directory("pageSize=1");
    const mine = data.cities.filter((item) => item.name.endsWith(stamp));
    assert.deepEqual(
      mine.map((item) => [item.name.toLowerCase(), item.storeCount]).sort(),
      [
        [city.toLowerCase(), 2],
        [otherCity.toLowerCase(), 1],
      ].sort(),
    );
  });

  it("finds a store by name, without accents, and by category", async () => {
    const byName = await directory(
      `q=${encodeURIComponent(`cafe pinolero ${stamp}`)}`,
    );
    assert.deepEqual(
      byName.items.map((item) => item.id),
      [ids.cafe],
    );
    const byCategory = await directory(
      `categoryId=${otherCategoryId}&city=${encodeURIComponent(city)}`,
    );
    assert.deepEqual(
      byCategory.items.map((item) => item.id),
      [ids.shoes],
    );
  });

  it("lists stores near a point, nearest first, with their distance", async () => {
    // A point by Masaya: Zapatos is closest, the store without a point is left out.
    const near = await directory(
      `lat=11.98&lng=-86.10&city=${encodeURIComponent(city)}`,
    );
    assert.deepEqual(
      near.items.map((item) => item.id),
      [ids.shoes, ids.cafe],
    );
    const [first, second] = near.items;
    assert.ok(first && first.distanceKm !== null && first.distanceKm < 2);
    assert.ok(
      second &&
        second.distanceKm !== null &&
        second.distanceKm > 20 &&
        second.distanceKm < 30,
    );
    const withoutPoint = await directory(
      `lat=11.98&lng=-86.10&q=${encodeURIComponent(`Ferretería ${stamp}`)}`,
    );
    assert.equal(withoutPoint.total, 0);
    const inRadius = await directory(
      `lat=11.98&lng=-86.10&radiusKm=10&city=${encodeURIComponent(city)}`,
    );
    assert.deepEqual(
      inRadius.items.map((item) => item.id),
      [ids.shoes],
    );
    const plain = await directory(`city=${encodeURIComponent(city)}`);
    assert.ok(plain.items.every((item) => item.distanceKm === null));
    for (const bad of ["lat=12", "lng=-86", "radiusKm=5", "lat=91&lng=0"]) {
      assert.equal(
        (await app.request(`/api/stores/directory?${bad}`)).status,
        400,
        bad,
      );
    }
  });

  it("pages the results and rejects bad queries", async () => {
    const first = await directory(
      `city=${encodeURIComponent(city)}&pageSize=1&page=1`,
    );
    const second = await directory(
      `city=${encodeURIComponent(city)}&pageSize=1&page=2`,
    );
    assert.equal(first.total, 2);
    assert.equal(first.items.length, 1);
    assert.equal(second.items.length, 1);
    assert.notEqual(first.items[0]?.id, second.items[0]?.id);
    assert.equal(
      (await app.request("/api/stores/directory?pageSize=61")).status,
      400,
    );
    assert.equal(
      (await app.request("/api/stores/directory?categoryId=nope")).status,
      400,
    );
  });
});
