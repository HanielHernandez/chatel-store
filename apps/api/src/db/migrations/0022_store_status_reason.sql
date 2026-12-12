ALTER TABLE "store" ADD COLUMN "status_reason" text;
--> statement-breakpoint
-- Only active stores are public: products of draft, suspended and closed
-- stores leave the search, and come back when the store is activated.
CREATE OR REPLACE FUNCTION refresh_product_search(ids text[]) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF ids IS NULL OR cardinality(ids) = 0 THEN
    RETURN;
  END IF;

  INSERT INTO product_search AS ps (
    product_id, store_id, store_name, store_slug, store_category_id,
    category_id, category_name, name, name_sort, description, sku, price,
    currency, image_url, created_at, updated_at, document
  )
  SELECT
    p.id, p.store_id, s.name, s.slug, s.category_id,
    c.id, c.name, p.name, btrim(lower(unaccent(p.name))), p.description,
    p.sku, p.price, p.currency, p.image_url, p.created_at, p.updated_at,
    search_document(p.name, c.name, p.sku, s.name, p.description)
  FROM product p
  JOIN store s ON s.id = p.store_id
  LEFT JOIN product_category c
    ON c.id = p.category_id AND c.deleted_at IS NULL
  WHERE p.id = ANY (ids)
    AND p.status = 'ACTIVE'
    AND p.deleted_at IS NULL
    AND s.deleted_at IS NULL
    AND s.status = 'ACTIVE'
  ON CONFLICT (product_id) DO UPDATE SET
    store_id = excluded.store_id,
    store_name = excluded.store_name,
    store_slug = excluded.store_slug,
    store_category_id = excluded.store_category_id,
    category_id = excluded.category_id,
    category_name = excluded.category_name,
    name = excluded.name,
    name_sort = excluded.name_sort,
    description = excluded.description,
    sku = excluded.sku,
    price = excluded.price,
    currency = excluded.currency,
    image_url = excluded.image_url,
    created_at = excluded.created_at,
    updated_at = excluded.updated_at,
    document = excluded.document;

  DELETE FROM product_search ps
  WHERE ps.product_id = ANY (ids)
    AND NOT EXISTS (
      SELECT 1
      FROM product p
      JOIN store s ON s.id = p.store_id
      WHERE p.id = ps.product_id
        AND p.status = 'ACTIVE'
        AND p.deleted_at IS NULL
        AND s.deleted_at IS NULL
        AND s.status = 'ACTIVE'
    );

  -- Words long enough to allow a typo (see product_search_query).
  INSERT INTO search_word (word)
  SELECT DISTINCT w
  FROM product_search ps,
    regexp_split_to_table(search_text(concat_ws(' ',
      ps.name, ps.category_name, ps.sku, ps.store_name, ps.description
    )), ' ') AS w
  WHERE ps.product_id = ANY (ids) AND length(w) >= 5
  ORDER BY w
  ON CONFLICT DO NOTHING;
END;
$$;
--> statement-breakpoint
DROP TRIGGER store_search ON store;
--> statement-breakpoint
CREATE TRIGGER store_search
AFTER UPDATE ON store
FOR EACH ROW
WHEN (
  OLD.name IS DISTINCT FROM NEW.name
  OR OLD.slug IS DISTINCT FROM NEW.slug
  OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at
  OR OLD.category_id IS DISTINCT FROM NEW.category_id
  OR OLD.status IS DISTINCT FROM NEW.status
)
EXECUTE FUNCTION product_search_store();
--> statement-breakpoint
SELECT refresh_product_search(ARRAY(SELECT id FROM product));
