CREATE TABLE "feature_flag" (
	"key" varchar(60) PRIMARY KEY NOT NULL,
	"name" varchar(80) NOT NULL,
	"description" text,
	"enabled_for_all" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by_user_id" text
);
--> statement-breakpoint
CREATE TABLE "store_feature_flag" (
	"flag_key" varchar(60) NOT NULL,
	"store_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_user_id" text,
	CONSTRAINT "store_feature_flag_flag_key_store_id_pk" PRIMARY KEY("flag_key","store_id")
);
--> statement-breakpoint
ALTER TABLE "feature_flag" ADD CONSTRAINT "feature_flag_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_feature_flag" ADD CONSTRAINT "store_feature_flag_flag_key_feature_flag_key_fk" FOREIGN KEY ("flag_key") REFERENCES "public"."feature_flag"("key") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_feature_flag" ADD CONSTRAINT "store_feature_flag_store_id_store_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."store"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_feature_flag" ADD CONSTRAINT "store_feature_flag_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
INSERT INTO "feature_flag" ("key", "name", "description", "enabled_for_all")
VALUES ('whatsapp', 'WhatsApp', 'Bandeja de WhatsApp y asistente de ventas que responde a los clientes.', false)
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
-- Stores that already linked a number keep the module on.
INSERT INTO "store_feature_flag" ("flag_key", "store_id")
SELECT 'whatsapp', "store_id" FROM "whatsapp_channel"
ON CONFLICT DO NOTHING;
