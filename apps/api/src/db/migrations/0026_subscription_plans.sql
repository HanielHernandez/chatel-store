CREATE TABLE "owner_invitation" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"plan_id" text NOT NULL,
	"price" numeric(12, 2) NOT NULL,
	"currency" varchar(3) DEFAULT 'NIO' NOT NULL,
	"payment_reference" varchar(100) NOT NULL,
	"status" varchar(20) DEFAULT 'PENDING' NOT NULL,
	"invited_by_user_id" text,
	"accepted_user_id" text,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "owner_invitation_status_check" CHECK ("owner_invitation"."status" in ('PENDING', 'ACCEPTED'))
);
--> statement-breakpoint
CREATE TABLE "owner_subscription" (
	"user_id" text PRIMARY KEY NOT NULL,
	"plan_id" text NOT NULL,
	"price" numeric(12, 2) NOT NULL,
	"currency" varchar(3) DEFAULT 'NIO' NOT NULL,
	"payment_reference" varchar(100),
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plan" (
	"id" text PRIMARY KEY NOT NULL,
	"name" varchar(60) NOT NULL,
	"price" numeric(12, 2) NOT NULL,
	"discount_price" numeric(12, 2),
	"currency" varchar(3) DEFAULT 'NIO' NOT NULL,
	"max_products" integer,
	"max_images_per_product" integer,
	"max_variants_per_product" integer,
	"max_storage_mb" integer,
	"max_imports_per_month" integer,
	"active" boolean DEFAULT true NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_price_nonnegative" CHECK ("plan"."price" >= 0),
	CONSTRAINT "plan_discount_price_nonnegative" CHECK ("plan"."discount_price" is null or "plan"."discount_price" >= 0),
	CONSTRAINT "plan_limits_nonnegative" CHECK (coalesce("plan"."max_products", 0) >= 0 and coalesce("plan"."max_images_per_product", 0) >= 0 and coalesce("plan"."max_variants_per_product", 0) >= 0 and coalesce("plan"."max_storage_mb", 0) >= 0 and coalesce("plan"."max_imports_per_month", 0) >= 0)
);
--> statement-breakpoint
CREATE TABLE "store_upload" (
	"key" text PRIMARY KEY NOT NULL,
	"url" text NOT NULL,
	"store_id" text NOT NULL,
	"bytes" integer NOT NULL,
	"uploaded_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_upload_bytes_nonnegative" CHECK ("store_upload"."bytes" >= 0)
);
--> statement-breakpoint
ALTER TABLE "owner_invitation" ADD CONSTRAINT "owner_invitation_plan_id_plan_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plan"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner_invitation" ADD CONSTRAINT "owner_invitation_invited_by_user_id_user_id_fk" FOREIGN KEY ("invited_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner_invitation" ADD CONSTRAINT "owner_invitation_accepted_user_id_user_id_fk" FOREIGN KEY ("accepted_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner_subscription" ADD CONSTRAINT "owner_subscription_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner_subscription" ADD CONSTRAINT "owner_subscription_plan_id_plan_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plan"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_upload" ADD CONSTRAINT "store_upload_store_id_store_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."store"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_upload" ADD CONSTRAINT "store_upload_uploaded_by_user_id_user_id_fk" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "owner_invitation_created_at_idx" ON "owner_invitation" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "owner_invitation_email_idx" ON "owner_invitation" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "owner_subscription_plan_id_idx" ON "owner_subscription" USING btree ("plan_id");--> statement-breakpoint
CREATE UNIQUE INDEX "plan_single_default_idx" ON "plan" USING btree ("is_default") WHERE "plan"."is_default";--> statement-breakpoint
CREATE INDEX "store_upload_store_id_idx" ON "store_upload" USING btree ("store_id");--> statement-breakpoint
CREATE INDEX "store_upload_url_idx" ON "store_upload" USING btree ("url");--> statement-breakpoint
-- The launch plan. Change a price or a limit with an UPDATE on "plan";
-- add a plan with an INSERT. A null limit means unlimited.
INSERT INTO "plan" ("id", "name", "price", "discount_price", "currency", "max_products", "max_images_per_product", "max_variants_per_product", "max_storage_mb", "max_imports_per_month", "active", "is_default", "sort_order")
VALUES ('pro', 'Pro', 200, 150, 'NIO', 200, 5, 20, 1024, 5, true, true, 0)
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint
-- Every current store owner gets Pro at the launch price (C$150).
INSERT INTO "owner_subscription" ("user_id", "plan_id", "price", "currency")
SELECT u."id", 'pro', 150, 'NIO'
FROM "user" u
WHERE coalesce(u."role", '') ~ '(^|,)\s*BUSINESS_OWNER\s*(,|$)'
   OR EXISTS (SELECT 1 FROM "store" s WHERE s."owner_user_id" = u."id" AND s."deleted_at" IS NULL)
ON CONFLICT ("user_id") DO NOTHING;
