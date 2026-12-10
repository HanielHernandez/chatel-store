ALTER TABLE "store" ADD COLUMN "currency" varchar(3) DEFAULT 'NIO' NOT NULL;
--> statement-breakpoint
-- A store takes the currency most of its priced products already use.
UPDATE "store" AS s
SET "currency" = sub."currency"
FROM (
  SELECT DISTINCT ON ("store_id") "store_id", "currency"
  FROM "product"
  WHERE "currency" IS NOT NULL AND "deleted_at" IS NULL
  GROUP BY "store_id", "currency"
  ORDER BY "store_id", count(*) DESC
) AS sub
WHERE sub."store_id" = s."id";
