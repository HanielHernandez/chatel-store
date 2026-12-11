-- A store's category is now part of every product's search document, so
-- changing it must queue the store's products for reindexing.
DROP TRIGGER store_search_outbox ON store;
--> statement-breakpoint
CREATE TRIGGER store_search_outbox
AFTER UPDATE ON store
FOR EACH ROW
WHEN (
  OLD.name IS DISTINCT FROM NEW.name
  OR OLD.slug IS DISTINCT FROM NEW.slug
  OR OLD.status IS DISTINCT FROM NEW.status
  OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at
  OR OLD.category_id IS DISTINCT FROM NEW.category_id
)
EXECUTE FUNCTION search_outbox_store();
