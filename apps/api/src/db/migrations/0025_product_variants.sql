CREATE TABLE "product_variant" (
	"id" text PRIMARY KEY NOT NULL,
	"product_id" text NOT NULL,
	"name" varchar(100) NOT NULL,
	"price" numeric(12, 2),
	"stock" integer,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_variant_price_nonnegative" CHECK ("product_variant"."price" is null or "product_variant"."price" >= 0),
	CONSTRAINT "product_variant_stock_nonnegative" CHECK ("product_variant"."stock" is null or "product_variant"."stock" >= 0)
);
--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "variant_id" text;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "variant_name" varchar(100);--> statement-breakpoint
ALTER TABLE "product_variant" ADD CONSTRAINT "product_variant_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_variant_product_id_idx" ON "product_variant" USING btree ("product_id","position");--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_variant_id_product_variant_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variant"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- A product's variants change its search row (sold out, variant names), so
-- variant writes refresh their products, like product writes do (see 0021).
CREATE FUNCTION product_variant_search_on_insert() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM refresh_product_search(ARRAY(SELECT product_id FROM new_rows));
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION product_variant_search_on_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM refresh_product_search(ARRAY(
    SELECT product_id FROM new_rows UNION SELECT product_id FROM old_rows
  ));
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION product_variant_search_on_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM refresh_product_search(ARRAY(SELECT product_id FROM old_rows));
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER product_variant_search_insert
AFTER INSERT ON product_variant
REFERENCING NEW TABLE AS new_rows
FOR EACH STATEMENT EXECUTE FUNCTION product_variant_search_on_insert();
--> statement-breakpoint
CREATE TRIGGER product_variant_search_update
AFTER UPDATE ON product_variant
REFERENCING NEW TABLE AS new_rows OLD TABLE AS old_rows
FOR EACH STATEMENT EXECUTE FUNCTION product_variant_search_on_update();
--> statement-breakpoint
CREATE TRIGGER product_variant_search_delete
AFTER DELETE ON product_variant
REFERENCING OLD TABLE AS old_rows
FOR EACH STATEMENT EXECUTE FUNCTION product_variant_search_on_delete();
--> statement-breakpoint
-- Same function as 0024, but a product with variants is sold out only when
-- every variant tracks stock and has none left, and variant names are
-- searchable (with the SKU's weight).
CREATE OR REPLACE FUNCTION refresh_product_search(ids text[]) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF ids IS NULL OR cardinality(ids) = 0 THEN
    RETURN;
  END IF;

  INSERT INTO product_search AS ps (
    product_id, store_id, store_name, store_slug, store_category_id,
    category_id, category_name, name, name_sort, description, sku, price,
    currency, image_url, sold_out, created_at, updated_at, document
  )
  SELECT
    p.id, p.store_id, s.name, s.slug, s.category_id,
    c.id, c.name, p.name, btrim(lower(unaccent(p.name))), p.description,
    p.sku, p.price, p.currency, p.image_url,
    CASE
      WHEN v.product_id IS NOT NULL THEN v.sold_out
      ELSE coalesce(p.stock = 0, false)
    END,
    p.created_at, p.updated_at,
    search_document(p.name, c.name, concat_ws(' ', p.sku, v.names), s.name,
      p.description)
  FROM product p
  JOIN store s ON s.id = p.store_id
  LEFT JOIN (
    SELECT
      product_id,
      string_agg(name, ' ' ORDER BY position) AS names,
      bool_and(coalesce(stock = 0, false)) AS sold_out
    FROM product_variant
    WHERE product_id = ANY (ids)
    GROUP BY product_id
  ) v ON v.product_id = p.id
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
    sold_out = excluded.sold_out,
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
