ALTER TABLE "orders" ADD COLUMN "status_history" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
-- Orders from before history was kept: only the steps that surely happened.
UPDATE "orders" SET "status_history" = CASE
  WHEN "status" = 'pending' THEN
    jsonb_build_array(jsonb_build_object('status', 'pending', 'at', to_char("created_at" at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))
  ELSE
    jsonb_build_array(
      jsonb_build_object('status', 'pending', 'at', to_char("created_at" at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
      jsonb_build_object('status', "status", 'at', to_char("updated_at" at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
    )
END;
