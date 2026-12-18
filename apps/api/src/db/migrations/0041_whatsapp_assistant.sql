CREATE TABLE "whatsapp_channel" (
	"id" text PRIMARY KEY NOT NULL,
	"store_id" text NOT NULL,
	"phone_number_id" varchar(40) NOT NULL,
	"display_phone" varchar(30),
	"bot_enabled" boolean DEFAULT false NOT NULL,
	"instructions" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_channel_store_id_unique" UNIQUE("store_id"),
	CONSTRAINT "whatsapp_channel_phone_number_id_unique" UNIQUE("phone_number_id")
);
--> statement-breakpoint
CREATE TABLE "whatsapp_conversation" (
	"id" text PRIMARY KEY NOT NULL,
	"channel_id" text NOT NULL,
	"store_id" text NOT NULL,
	"wa_id" varchar(20) NOT NULL,
	"customer_name" varchar(120),
	"mode" varchar(10) DEFAULT 'bot' NOT NULL,
	"handoff_reason" text,
	"last_customer_message_at" timestamp with time zone,
	"last_message_at" timestamp with time zone DEFAULT now() NOT NULL,
	"owner_seen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_conversation_mode_check" CHECK ("whatsapp_conversation"."mode" in ('bot', 'human'))
);
--> statement-breakpoint
CREATE TABLE "whatsapp_message" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "whatsapp_message_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"conversation_id" text NOT NULL,
	"author" varchar(10) NOT NULL,
	"kind" varchar(20) DEFAULT 'text' NOT NULL,
	"body" text,
	"wa_message_id" varchar(200),
	"status" varchar(10) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_message_wa_message_id_unique" UNIQUE("wa_message_id"),
	CONSTRAINT "whatsapp_message_author_check" CHECK ("whatsapp_message"."author" in ('customer', 'bot', 'owner', 'system')),
	CONSTRAINT "whatsapp_message_status_check" CHECK ("whatsapp_message"."status" in ('received', 'sent', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "customer_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "source" varchar(10) DEFAULT 'web' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "whatsapp_conversation_id" text;--> statement-breakpoint
ALTER TABLE "whatsapp_channel" ADD CONSTRAINT "whatsapp_channel_store_id_store_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."store"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_conversation" ADD CONSTRAINT "whatsapp_conversation_channel_id_whatsapp_channel_id_fk" FOREIGN KEY ("channel_id") REFERENCES "public"."whatsapp_channel"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_conversation" ADD CONSTRAINT "whatsapp_conversation_store_id_store_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."store"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_message" ADD CONSTRAINT "whatsapp_message_conversation_id_whatsapp_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."whatsapp_conversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_conversation_channel_wa_idx" ON "whatsapp_conversation" USING btree ("channel_id","wa_id");--> statement-breakpoint
CREATE INDEX "whatsapp_conversation_store_last_idx" ON "whatsapp_conversation" USING btree ("store_id","last_message_at");--> statement-breakpoint
CREATE INDEX "whatsapp_message_conversation_idx" ON "whatsapp_message" USING btree ("conversation_id","id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_whatsapp_conversation_id_whatsapp_conversation_id_fk" FOREIGN KEY ("whatsapp_conversation_id") REFERENCES "public"."whatsapp_conversation"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "orders_guest_idempotency_idx" ON "orders" USING btree ("idempotency_key") WHERE "orders"."customer_id" is null;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_source_check" CHECK ("orders"."source" in ('web', 'whatsapp'));--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_web_has_customer" CHECK ("orders"."source" <> 'web' or "orders"."customer_id" is not null);;--> statement-breakpoint
CREATE OR REPLACE FUNCTION notify_order_update() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  kind text;
  store_row record;
BEGIN
  -- An order the WhatsApp assistant placed has no account to notify; the
  -- API tells the buyer on WhatsApp instead.
  IF NEW.customer_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    IF NEW.status = 'cancelled' THEN
      RETURN NEW;
    END IF;
    kind := 'order_status';
  ELSIF OLD.total IS DISTINCT FROM NEW.total AND NEW.status = 'pending' THEN
    kind := 'order_total';
  ELSE
    RETURN NEW;
  END IF;
  SELECT s.name, s.slug INTO store_row FROM "store" s WHERE s.id = NEW.store_id;
  INSERT INTO "notification" ("user_id", "type", "store_id", "data")
  VALUES (
    NEW.customer_id,
    kind,
    NEW.store_id,
    jsonb_strip_nulls(jsonb_build_object(
      'orderId', NEW.id,
      'from', OLD.status,
      'status', NEW.status,
      'fulfillment', NEW.fulfillment,
      'currency', NEW.currency,
      'total', NEW.total,
      'previousTotal', OLD.total,
      'deliveryFee', NEW.delivery_fee,
      'adjustment', NEW.adjustment,
      'adjustmentNote', NEW.adjustment_note,
      'storeName', store_row.name,
      'storeSlug', store_row.slug
    ))
  );
  RETURN NEW;
END;
$$;
--> statement-breakpoint
-- The owner's notice says when an order came from WhatsApp.
CREATE OR REPLACE FUNCTION notify_new_order() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  store_row record;
BEGIN
  SELECT s.name, s.slug, s.owner_user_id INTO store_row FROM "store" s WHERE s.id = NEW.store_id;
  -- An owner ordering from their own store needs no notice.
  IF store_row.owner_user_id IS NULL OR store_row.owner_user_id IS NOT DISTINCT FROM NEW.customer_id THEN
    RETURN NEW;
  END IF;
  INSERT INTO "notification" ("user_id", "type", "store_id", "data")
  VALUES (
    store_row.owner_user_id,
    'order_new',
    NEW.store_id,
    jsonb_strip_nulls(jsonb_build_object(
      'orderId', NEW.id,
      'status', NEW.status,
      'contactName', NEW.contact_name,
      'fulfillment', NEW.fulfillment,
      'paymentMethod', NEW.payment_method,
      'currency', NEW.currency,
      'total', NEW.total,
      'storeName', store_row.name,
      'storeSlug', store_row.slug,
      'source', NEW.source
    ))
  );
  RETURN NEW;
END;
$$;
