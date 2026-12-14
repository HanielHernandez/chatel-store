CREATE TABLE "file" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"url" text NOT NULL,
	"kind" varchar(20) NOT NULL,
	"content_type" varchar(50) NOT NULL,
	"bytes" integer,
	"store_id" text,
	"uploaded_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "file_key_unique" UNIQUE("key"),
	CONSTRAINT "file_url_unique" UNIQUE("url"),
	CONSTRAINT "file_kind_check" CHECK ("file"."kind" in ('product', 'logo', 'cover', 'avatar')),
	CONSTRAINT "file_bytes_nonnegative" CHECK ("file"."bytes" >= 0)
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "image_file_id" text;--> statement-breakpoint
ALTER TABLE "product_image" ADD COLUMN "file_id" text;--> statement-breakpoint
ALTER TABLE "store" ADD COLUMN "logo_file_id" text;--> statement-breakpoint
ALTER TABLE "store" ADD COLUMN "cover_file_id" text;--> statement-breakpoint
ALTER TABLE "file" ADD CONSTRAINT "file_store_id_store_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."store"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file" ADD CONSTRAINT "file_uploaded_by_user_id_user_id_fk" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "file_store_id_created_at_idx" ON "file" USING btree ("store_id","created_at");--> statement-breakpoint
CREATE INDEX "file_uploaded_by_user_id_idx" ON "file" USING btree ("uploaded_by_user_id");--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_image_file_id_file_id_fk" FOREIGN KEY ("image_file_id") REFERENCES "public"."file"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_image" ADD CONSTRAINT "product_image_file_id_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."file"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store" ADD CONSTRAINT "store_logo_file_id_file_id_fk" FOREIGN KEY ("logo_file_id") REFERENCES "public"."file"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store" ADD CONSTRAINT "store_cover_file_id_file_id_fk" FOREIGN KEY ("cover_file_id") REFERENCES "public"."file"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Product photos recorded since 0026 become files; their product images point to them.
INSERT INTO "file" ("id", "key", "url", "kind", "content_type", "bytes", "store_id", "uploaded_by_user_id", "created_at")
SELECT
	gen_random_uuid()::text,
	u."key",
	u."url",
	'product',
	CASE
		WHEN u."key" ILIKE '%.png' THEN 'image/png'
		WHEN u."key" ILIKE '%.webp' THEN 'image/webp'
		ELSE 'image/jpeg'
	END,
	u."bytes",
	u."store_id",
	u."uploaded_by_user_id",
	u."created_at"
FROM "store_upload" u
ON CONFLICT DO NOTHING;--> statement-breakpoint
UPDATE "product_image" pi SET "file_id" = f."id" FROM "file" f WHERE f."url" = pi."url";
