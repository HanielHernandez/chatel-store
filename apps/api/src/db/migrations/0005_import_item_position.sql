DROP INDEX "import_items_job_id_idx";--> statement-breakpoint
ALTER TABLE "import_items" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "import_items" ADD COLUMN "source_row" integer;--> statement-breakpoint
CREATE INDEX "import_items_job_position_idx" ON "import_items" USING btree ("job_id","position");