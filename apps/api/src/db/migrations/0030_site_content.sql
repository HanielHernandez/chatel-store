CREATE TABLE "site_banner" (
	"id" text PRIMARY KEY NOT NULL,
	"kicker" varchar(40),
	"title" varchar(80),
	"text" varchar(200),
	"link_url" text,
	"link_label" varchar(30),
	"image_url" text,
	"image_file_id" text,
	"mobile_image_url" text,
	"mobile_image_file_id" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_banner_dates_check" CHECK ("site_banner"."starts_at" is null or "site_banner"."ends_at" is null or "site_banner"."starts_at" < "site_banner"."ends_at"),
	CONSTRAINT "site_banner_content_check" CHECK ("site_banner"."image_url" is not null or "site_banner"."title" is not null)
);
--> statement-breakpoint
CREATE TABLE "site_notice" (
	"id" text PRIMARY KEY NOT NULL,
	"message" varchar(200) NOT NULL,
	"link_url" text,
	"link_label" varchar(40),
	"visible" boolean DEFAULT true NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by_user_id" text,
	CONSTRAINT "site_notice_dates_check" CHECK ("site_notice"."starts_at" is null or "site_notice"."ends_at" is null or "site_notice"."starts_at" < "site_notice"."ends_at")
);
--> statement-breakpoint
ALTER TABLE "file" DROP CONSTRAINT "file_kind_check";--> statement-breakpoint
ALTER TABLE "site_banner" ADD CONSTRAINT "site_banner_image_file_id_file_id_fk" FOREIGN KEY ("image_file_id") REFERENCES "public"."file"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_banner" ADD CONSTRAINT "site_banner_mobile_image_file_id_file_id_fk" FOREIGN KEY ("mobile_image_file_id") REFERENCES "public"."file"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_notice" ADD CONSTRAINT "site_notice_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "site_banner_sort_order_idx" ON "site_banner" USING btree ("sort_order");--> statement-breakpoint
ALTER TABLE "file" ADD CONSTRAINT "file_kind_check" CHECK ("file"."kind" in ('product', 'logo', 'cover', 'avatar', 'banner'));--> statement-breakpoint
-- The notice and slides the site showed in code until now, so nothing changes on deploy.
INSERT INTO "site_notice" ("id", "message", "visible")
VALUES ('main', 'Lanzamiento: publicá tu tienda gratis. Después, C$50 al mes y sin comisión por pedido.', true)
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "site_banner" ("id", "kicker", "title", "text", "link_url", "link_label", "sort_order")
VALUES
	(gen_random_uuid()::text, 'Comercio local', 'Descubrí. Elegí. Comprá.', 'Tiendas de Nicaragua en un solo lugar. El negocio confirma el pedido.', '#tiendas', 'Explorar tiendas', 0),
	(gen_random_uuid()::text, 'Moda', 'Anne & Mona en Altamira.', 'Lino, color y piezas hechas para el clima de Managua.', '#tiendas', 'Explorar tiendas', 1),
	(gen_random_uuid()::text, 'Alimentos', 'Repostería de la semana.', 'Dulce Horneado confirma el pedido y coordina el retiro o el envío.', '#tiendas', 'Explorar tiendas', 2);
