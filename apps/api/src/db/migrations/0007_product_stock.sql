ALTER TABLE "product" ADD COLUMN "stock" integer;--> statement-breakpoint
ALTER TABLE "product" ADD CONSTRAINT "product_stock_nonnegative" CHECK ("product"."stock" is null or "product"."stock" >= 0);