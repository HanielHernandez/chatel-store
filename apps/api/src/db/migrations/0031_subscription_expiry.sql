CREATE TABLE "subscription_notice" (
	"user_id" text NOT NULL,
	"kind" varchar(30) NOT NULL,
	"paid_until" timestamp with time zone NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_notice_user_id_kind_paid_until_pk" PRIMARY KEY("user_id","kind","paid_until"),
	CONSTRAINT "subscription_notice_kind_check" CHECK ("subscription_notice"."kind" in ('EXPIRES_IN_7_DAYS', 'EXPIRES_IN_1_DAY', 'SUSPENDED'))
);
--> statement-breakpoint
CREATE TABLE "subscription_payment" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"plan_id" text NOT NULL,
	"months" integer NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"currency" varchar(3) DEFAULT 'NIO' NOT NULL,
	"payment_reference" varchar(100),
	"note" varchar(300),
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"recorded_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_payment_months_check" CHECK ("subscription_payment"."months" between 1 and 24),
	CONSTRAINT "subscription_payment_amount_check" CHECK ("subscription_payment"."amount" >= 0)
);
--> statement-breakpoint
ALTER TABLE "store" ADD COLUMN "suspended_for_payment" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "owner_subscription" ADD COLUMN "paid_until" timestamp with time zone DEFAULT now() + interval '1 month' NOT NULL;--> statement-breakpoint
-- Existing owners paid one month when they accepted their invitation.
UPDATE "owner_subscription" SET "paid_until" = "started_at" + interval '1 month';--> statement-breakpoint
ALTER TABLE "subscription_notice" ADD CONSTRAINT "subscription_notice_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payment" ADD CONSTRAINT "subscription_payment_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payment" ADD CONSTRAINT "subscription_payment_plan_id_plan_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plan"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payment" ADD CONSTRAINT "subscription_payment_recorded_by_user_id_user_id_fk" FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "subscription_payment_user_id_idx" ON "subscription_payment" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "owner_subscription_paid_until_idx" ON "owner_subscription" USING btree ("paid_until");--> statement-breakpoint
-- The first payment of each existing owner, from their invitation.
INSERT INTO "subscription_payment" ("id", "user_id", "plan_id", "months", "amount", "currency", "payment_reference", "period_start", "period_end", "created_at")
SELECT gen_random_uuid()::text, "user_id", "plan_id", 1, "price", "currency", "payment_reference", "started_at", "paid_until", "started_at"
FROM "owner_subscription";
