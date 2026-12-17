import { randomUUID } from "node:crypto";
import { and, count, eq, gte, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import { productSuggestionUses } from "../../db/schema/imports.js";
import { ApiError } from "../../http/errors.js";

/** Most photo analyses one user may run per calendar month (Nicaragua time). */
export const monthlySuggestionLimit = 100;

/** The start of the current month in Nicaragua, as a timestamp. */
const monthStart = sql`(date_trunc('month', now() at time zone 'America/Managua') at time zone 'America/Managua')`;

/** Seconds until the next month starts in Nicaragua: when the count resets. */
const secondsToNextMonth = sql`extract(epoch from ((date_trunc('month', now() at time zone 'America/Managua') + interval '1 month') at time zone 'America/Managua') - now())::int`;

/**
 * Takes one of the user's analyses before the AI is called. A per-user
 * advisory lock makes concurrent requests count each other. Throws 429 when
 * the month's limit is reached; otherwise returns the id to give back with
 * `releaseSuggestion` if the analysis fails.
 */
export async function reserveSuggestion(userId: string): Promise<string> {
  const reserved = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`product-suggestions:${userId}`}))`,
    );
    const [used] = await tx
      .select({ total: count() })
      .from(productSuggestionUses)
      .where(
        and(
          eq(productSuggestionUses.userId, userId),
          gte(productSuggestionUses.createdAt, monthStart),
        ),
      );
    if ((used?.total ?? 0) >= monthlySuggestionLimit) {
      const result = await tx.execute<{ seconds: number }>(
        sql`select ${secondsToNextMonth} as seconds`,
      );
      return {
        id: null,
        retryAfterSeconds: Math.max(1, Number(result.rows[0]?.seconds ?? 60)),
      };
    }
    const id = randomUUID();
    await tx.insert(productSuggestionUses).values({ id, userId });
    return { id, retryAfterSeconds: 0 };
  });

  if (reserved.id) {
    return reserved.id;
  }
  throw new ApiError(
    429,
    "RATE_LIMITED",
    `Llegaste al máximo de ${monthlySuggestionLimit} análisis de fotos este mes. Se renueva el primer día del mes. Podés seguir creando productos a mano.`,
    {
      limit: monthlySuggestionLimit,
      retryAfterSeconds: reserved.retryAfterSeconds,
    },
    { "Retry-After": String(reserved.retryAfterSeconds) },
  );
}

/** Gives back an analysis that did not produce a suggestion. */
export async function releaseSuggestion(id: string): Promise<void> {
  await db
    .delete(productSuggestionUses)
    .where(eq(productSuggestionUses.id, id));
}
