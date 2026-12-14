CREATE TABLE "notification" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "notification_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"user_id" text NOT NULL,
	"type" varchar(30) NOT NULL,
	"store_id" text,
	"import_job_id" text,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_store_id_store_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."store"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_import_job_id_import_jobs_id_fk" FOREIGN KEY ("import_job_id") REFERENCES "public"."import_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notification_user_id_id_idx" ON "notification" USING btree ("user_id","id");--> statement-breakpoint
CREATE INDEX "notification_created_at_idx" ON "notification" USING btree ("created_at");--> statement-breakpoint
-- Every import status change the owner should hear about becomes a
-- notification for the user who uploaded it, whichever code path made it.
CREATE OR REPLACE FUNCTION notify_import_status() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  kind text;
  store_row record;
BEGIN
  kind := CASE NEW.status
    WHEN 'queued' THEN 'import_progress'
    WHEN 'processing' THEN 'import_progress'
    WHEN 'review' THEN 'import_review'
    WHEN 'failed' THEN 'import_failed'
    WHEN 'completed' THEN 'import_completed'
    ELSE NULL
  END;
  IF kind IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT s.name, s.slug, s.status INTO store_row FROM "store" s WHERE s.id = NEW.store_id;
  INSERT INTO "notification" ("user_id", "type", "store_id", "import_job_id", "data", "read_at")
  VALUES (
    NEW.user_id,
    kind,
    NEW.store_id,
    NEW.id,
    jsonb_strip_nulls(jsonb_build_object(
      'status', NEW.status,
      'kind', NEW.kind,
      'filename', NEW.original_filename,
      'totalItems', NEW.total_items,
      'error', NEW.error,
      'result', NEW.confirm_result,
      'storeName', store_row.name,
      'storeSlug', store_row.slug,
      'storeStatus', store_row.status
    )),
    CASE WHEN kind = 'import_progress' THEN now() ELSE NULL END
  );
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "import_jobs_notify_status"
AFTER UPDATE OF "status" ON "import_jobs"
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION notify_import_status();
--> statement-breakpoint
-- A store's owner hears when it is published, suspended, reactivated or
-- closed, by them, an admin or the subscription cron.
CREATE OR REPLACE FUNCTION notify_store_status() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "notification" ("user_id", "type", "store_id", "data")
  VALUES (
    NEW.owner_user_id,
    'store_status',
    NEW.id,
    jsonb_strip_nulls(jsonb_build_object(
      'from', OLD.status,
      'status', NEW.status,
      'storeName', NEW.name,
      'storeSlug', NEW.slug,
      'reason', NEW.status_reason,
      'forPayment', NEW.suspended_for_payment
    ))
  );
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "store_notify_status"
AFTER UPDATE OF "status" ON "store"
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.deleted_at IS NULL)
EXECUTE FUNCTION notify_store_status();
