ALTER TABLE "user" ADD COLUMN "customer_tour_seen_at" timestamp with time zone;--> statement-breakpoint
-- The buyer hears when the store moves their order (accepted, ready,
-- completed, rejected) or changes its total (delivery fee, discount or extra
-- charge) before accepting it, whichever code path made the change. Their
-- own cancel isn't news to them.
CREATE OR REPLACE FUNCTION notify_order_update() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  kind text;
  store_row record;
BEGIN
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
CREATE TRIGGER "orders_notify_update"
AFTER UPDATE OF "status", "delivery_fee", "adjustment" ON "orders"
FOR EACH ROW
EXECUTE FUNCTION notify_order_update();
