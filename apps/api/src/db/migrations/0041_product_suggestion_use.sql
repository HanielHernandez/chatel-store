CREATE TABLE "product_suggestion_use" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "product_suggestion_use" ADD CONSTRAINT "product_suggestion_use_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_suggestion_use_user_created_idx" ON "product_suggestion_use" USING btree ("user_id","created_at");