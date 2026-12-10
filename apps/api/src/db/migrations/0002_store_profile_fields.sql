ALTER TABLE "store" RENAME COLUMN "banner_url" TO "cover_image_url";--> statement-breakpoint
ALTER TABLE "store" ALTER COLUMN "name" SET DATA TYPE varchar(150) USING left("name", 150);--> statement-breakpoint
ALTER TABLE "store" ADD COLUMN "slug" varchar(180);--> statement-breakpoint
UPDATE "store"
SET "slug" = COALESCE(
  NULLIF(
    left(
      trim(both '-' from regexp_replace(lower("name"), '[^a-z0-9]+', '-', 'g')),
      170
    ),
    ''
  ),
  'tienda'
);--> statement-breakpoint
WITH "ranked" AS (
  SELECT "id", row_number() OVER (PARTITION BY "slug" ORDER BY "id") AS "n"
  FROM "store"
)
UPDATE "store" AS "store"
SET "slug" = left("store"."slug", 171) || '-' || "ranked"."n"
FROM "ranked"
WHERE "store"."id" = "ranked"."id" AND "ranked"."n" > 1;--> statement-breakpoint
ALTER TABLE "store" ALTER COLUMN "slug" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "store" ADD CONSTRAINT "store_slug_unique" UNIQUE("slug");--> statement-breakpoint
ALTER TABLE "store" ALTER COLUMN "description" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "store" ALTER COLUMN "address" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "store" ALTER COLUMN "phone" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "store" ALTER COLUMN "phone" SET DATA TYPE varchar(30) USING left("phone", 30);--> statement-breakpoint
ALTER TABLE "store" ADD COLUMN "whatsapp" varchar(30);--> statement-breakpoint
ALTER TABLE "store" DROP CONSTRAINT "store_latitude_range";--> statement-breakpoint
ALTER TABLE "store" DROP CONSTRAINT "store_longitude_range";--> statement-breakpoint
ALTER TABLE "store" ALTER COLUMN "latitude" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "store" ALTER COLUMN "longitude" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "store" ALTER COLUMN "latitude" SET DATA TYPE numeric(10, 7) USING "latitude"::numeric(10, 7);--> statement-breakpoint
ALTER TABLE "store" ALTER COLUMN "longitude" SET DATA TYPE numeric(10, 7) USING "longitude"::numeric(10, 7);--> statement-breakpoint
ALTER TABLE "store" ADD CONSTRAINT "store_latitude_range" CHECK ("latitude" is null or ("latitude" >= -90 and "latitude" <= 90));--> statement-breakpoint
ALTER TABLE "store" ADD CONSTRAINT "store_longitude_range" CHECK ("longitude" is null or ("longitude" >= -180 and "longitude" <= 180));--> statement-breakpoint
ALTER TABLE "store" ADD COLUMN "opening_hours" jsonb;--> statement-breakpoint
ALTER TABLE "store" ADD COLUMN "status" varchar(30) DEFAULT 'DRAFT' NOT NULL;--> statement-breakpoint
ALTER TABLE "store" ADD CONSTRAINT "store_status_check" CHECK ("status" in ('DRAFT', 'ACTIVE', 'SUSPENDED', 'CLOSED'));--> statement-breakpoint
ALTER TABLE "store" ALTER COLUMN "created_at" SET DATA TYPE timestamp with time zone USING "created_at" AT TIME ZONE 'UTC';--> statement-breakpoint
ALTER TABLE "store" ALTER COLUMN "updated_at" SET DATA TYPE timestamp with time zone USING "updated_at" AT TIME ZONE 'UTC';--> statement-breakpoint
ALTER TABLE "store" ALTER COLUMN "deleted_at" SET DATA TYPE timestamp with time zone USING "deleted_at" AT TIME ZONE 'UTC';
