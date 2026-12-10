CREATE TABLE "category" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "store" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"logo_url" text,
	"banner_url" text,
	"address" text NOT NULL,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"category_id" text NOT NULL,
	"phone" text NOT NULL,
	"email" text NOT NULL,
	"owner_user_id" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp,
	CONSTRAINT "store_latitude_range" CHECK ("store"."latitude" >= -90 and "store"."latitude" <= 90),
	CONSTRAINT "store_longitude_range" CHECK ("store"."longitude" >= -180 and "store"."longitude" <= 180)
);
--> statement-breakpoint
ALTER TABLE "store" ADD CONSTRAINT "store_category_id_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."category"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store" ADD CONSTRAINT "store_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "category_name_active_idx" ON "category" USING btree (lower("name")) WHERE "category"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "category_sort_order_idx" ON "category" USING btree ("sort_order");--> statement-breakpoint
CREATE INDEX "store_owner_user_id_idx" ON "store" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "store_category_id_idx" ON "store" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "store_sort_order_idx" ON "store" USING btree ("sort_order");