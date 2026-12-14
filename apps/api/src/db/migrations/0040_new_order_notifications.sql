-- The store's owner hears about every new order, however it was placed.
CREATE OR REPLACE FUNCTION notify_new_order() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  store_row record;
BEGIN
  SELECT s.name, s.slug, s.owner_user_id INTO store_row FROM "store" s WHERE s.id = NEW.store_id;
  -- An owner ordering from their own store needs no notice.
  IF store_row.owner_user_id IS NULL OR store_row.owner_user_id = NEW.customer_id THEN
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
      'storeSlug', store_row.slug
    ))
  );
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "orders_notify_new"
AFTER INSERT ON "orders"
FOR EACH ROW
EXECUTE FUNCTION notify_new_order();
