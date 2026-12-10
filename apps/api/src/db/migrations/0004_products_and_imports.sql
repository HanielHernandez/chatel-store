CREATE TABLE "product" (
	"id" text PRIMARY KEY NOT NULL,
	"store_id" text NOT NULL,
	"name" varchar(200) NOT NULL,
	"description" text,
	"price" numeric(12, 2),
	"currency" varchar(3),
	"sku" varchar(100),
	"image_url" text,
	"status" varchar(20) DEFAULT 'DRAFT' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "product_status_check" CHECK ("product"."status" in ('DRAFT', 'ACTIVE', 'ARCHIVED')),
	CONSTRAINT "product_currency_check" CHECK ("product"."currency" is null or "product"."currency" in ('NIO', 'USD')),
	CONSTRAINT "product_price_nonnegative" CHECK ("product"."price" is null or "product"."price" >= 0),
	CONSTRAINT "product_price_has_currency" CHECK ("product"."price" is null or "product"."currency" is not null),
	CONSTRAINT "product_active_has_price" CHECK ("product"."status" <> 'ACTIVE' or "product"."price" is not null)
);
--> statement-breakpoint
CREATE TABLE "import_items" (
	"id" text PRIMARY KEY NOT NULL,
	"job_id" text NOT NULL,
	"data" jsonb NOT NULL,
	"valid" boolean DEFAULT false NOT NULL,
	"errors" jsonb,
	"action" varchar(10) DEFAULT 'create' NOT NULL,
	"matched_product_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "import_items_action_check" CHECK ("import_items"."action" in ('create', 'update', 'skip'))
);
--> statement-breakpoint
CREATE TABLE "import_jobs" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"store_id" text NOT NULL,
	"kind" varchar(10) NOT NULL,
	"storage_key" text NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"status" varchar(20) DEFAULT 'queued' NOT NULL,
	"total_items" integer DEFAULT 0 NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "import_jobs_kind_check" CHECK ("import_jobs"."kind" in ('image', 'sheet')),
	CONSTRAINT "import_jobs_status_check" CHECK ("import_jobs"."status" in ('queued', 'processing', 'review', 'completed', 'failed')),
	CONSTRAINT "import_jobs_total_items_check" CHECK ("import_jobs"."total_items" >= 0)
);
--> statement-breakpoint
ALTER TABLE "product" ADD CONSTRAINT "product_store_id_store_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."store"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_items" ADD CONSTRAINT "import_items_job_id_import_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."import_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_items" ADD CONSTRAINT "import_items_matched_product_id_product_id_fk" FOREIGN KEY ("matched_product_id") REFERENCES "public"."product"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_jobs" ADD CONSTRAINT "import_jobs_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_jobs" ADD CONSTRAINT "import_jobs_store_id_store_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."store"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_store_id_idx" ON "product" USING btree ("store_id");--> statement-breakpoint
CREATE UNIQUE INDEX "product_store_sku_active_idx" ON "product" USING btree ("store_id",lower("sku")) WHERE "product"."sku" is not null and "product"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "import_items_job_id_idx" ON "import_items" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX "import_jobs_user_id_idx" ON "import_jobs" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "import_jobs_store_id_idx" ON "import_jobs" USING btree ("store_id");