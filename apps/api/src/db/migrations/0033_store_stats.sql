CREATE TABLE "store_daily_stat" (
	"store_id" text NOT NULL,
	"day" date NOT NULL,
	"store_views" integer DEFAULT 0 NOT NULL,
	"product_views" integer DEFAULT 0 NOT NULL,
	"visitors" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "store_daily_stat_store_id_day_pk" PRIMARY KEY("store_id","day"),
	CONSTRAINT "store_daily_stat_nonnegative" CHECK ("store_daily_stat"."store_views" >= 0 and "store_daily_stat"."product_views" >= 0 and "store_daily_stat"."visitors" >= 0)
);
--> statement-breakpoint
CREATE TABLE "store_visitor_seen" (
	"day" date NOT NULL,
	"visitor" varchar(32) NOT NULL,
	CONSTRAINT "store_visitor_seen_day_visitor_pk" PRIMARY KEY("day","visitor")
);
--> statement-breakpoint
ALTER TABLE "store_daily_stat" ADD CONSTRAINT "store_daily_stat_store_id_store_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."store"("id") ON DELETE cascade ON UPDATE no action;