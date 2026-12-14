ALTER TABLE "store" ADD COLUMN "city" varchar(80);--> statement-breakpoint
CREATE INDEX "store_city_idx" ON "store" USING btree (lower("city"));--> statement-breakpoint
-- The seeded "Explorar tiendas" slides pointed at the home section; send them to the directory. Edited links stay as they are.
UPDATE "site_banner" SET "link_url" = '/stores' WHERE "link_url" = '#tiendas';
