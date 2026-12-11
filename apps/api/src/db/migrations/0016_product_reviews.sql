CREATE TABLE "product_review" (
	"id" text PRIMARY KEY NOT NULL,
	"product_id" text NOT NULL,
	"user_id" text NOT NULL,
	"rating" smallint NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_review_rating_check" CHECK ("product_review"."rating" between 1 and 5)
);
--> statement-breakpoint
ALTER TABLE "product" ADD COLUMN "avg_rating" numeric(3, 2);--> statement-breakpoint
ALTER TABLE "product" ADD COLUMN "review_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "store" ADD COLUMN "avg_rating" numeric(3, 2);--> statement-breakpoint
ALTER TABLE "store" ADD COLUMN "review_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "product_review" ADD CONSTRAINT "product_review_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_review" ADD CONSTRAINT "product_review_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "product_review_product_user_idx" ON "product_review" USING btree ("product_id","user_id");--> statement-breakpoint
CREATE INDEX "product_review_product_created_idx" ON "product_review" USING btree ("product_id","created_at");--> statement-breakpoint
CREATE INDEX "product_review_product_rating_idx" ON "product_review" USING btree ("product_id","rating");