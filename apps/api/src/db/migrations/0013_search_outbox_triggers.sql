-- Every change that can alter a product's search document adds a row to
-- search_outbox in the same transaction, so no write path can skip the
-- search index. The search sync worker turns category and store rows into
-- their products.
CREATE FUNCTION search_outbox_product() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO search_outbox (entity, entity_id)
  VALUES ('product', COALESCE(NEW.id, OLD.id));
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER product_search_outbox
AFTER INSERT OR UPDATE OR DELETE ON product
FOR EACH ROW EXECUTE FUNCTION search_outbox_product();
--> statement-breakpoint
CREATE FUNCTION search_outbox_product_category() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO search_outbox (entity, entity_id) VALUES ('category', NEW.id);
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER product_category_search_outbox
AFTER UPDATE ON product_category
FOR EACH ROW
WHEN (
  OLD.name IS DISTINCT FROM NEW.name
  OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at
)
EXECUTE FUNCTION search_outbox_product_category();
--> statement-breakpoint
CREATE FUNCTION search_outbox_store() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO search_outbox (entity, entity_id) VALUES ('store', NEW.id);
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER store_search_outbox
AFTER UPDATE ON store
FOR EACH ROW
WHEN (
  OLD.name IS DISTINCT FROM NEW.name
  OR OLD.slug IS DISTINCT FROM NEW.slug
  OR OLD.status IS DISTINCT FROM NEW.status
  OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at
)
EXECUTE FUNCTION search_outbox_store();
--> statement-breakpoint
-- Products that existed before search: index them on the first sync.
INSERT INTO search_outbox (entity, entity_id) SELECT 'product', id FROM product;
