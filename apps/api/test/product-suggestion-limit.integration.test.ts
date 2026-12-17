import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, describe, it } from "node:test";
import { eq } from "drizzle-orm";

process.env.NODE_ENV = "test";

const { db, pool } = await import("../src/db/client.ts");
const { user } = await import("../src/db/schema/auth.ts");
const { productSuggestionUses } = await import("../src/db/schema/imports.ts");
const { ApiError } = await import("../src/http/errors.ts");
const { monthlySuggestionLimit, releaseSuggestion, reserveSuggestion } =
  await import("../src/modules/products/suggestion-limit.ts");

const ready = await pool
  .query('select 1 from "product_suggestion_use" limit 1')
  .then(() => true)
  .catch(() => false);

describe("product suggestion limit", {
  concurrency: 1,
  skip: ready ? false : "the product_suggestion_use table is not migrated",
}, () => {
  const userId = randomUUID();

  after(async () => {
    await db.delete(user).where(eq(user.id, userId));
    await pool.end();
  });

  it("stops at the monthly limit and gives back failed analyses", async () => {
    await db.insert(user).values({
      id: userId,
      name: "Suggestion limit",
      email: `suggestion-${userId}@chatel.test`,
      emailVerified: true,
    });
    await db.insert(productSuggestionUses).values(
      Array.from({ length: monthlySuggestionLimit - 1 }, () => ({
        id: randomUUID(),
        userId,
      })),
    );

    const last = await reserveSuggestion(userId);
    await assert.rejects(
      reserveSuggestion(userId),
      (error: unknown) =>
        error instanceof ApiError &&
        error.status === 429 &&
        error.code === "RATE_LIMITED",
    );

    await releaseSuggestion(last);
    await reserveSuggestion(userId);
  });

  it("starts over with a new month", async () => {
    await db
      .update(productSuggestionUses)
      .set({ createdAt: new Date(Date.now() - 45 * 24 * 60 * 60 * 1000) })
      .where(eq(productSuggestionUses.userId, userId));
    await reserveSuggestion(userId);
  });
});
