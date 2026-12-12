-- Product search moves from Meilisearch to Postgres full-text search.
-- product_search holds one row per public product (active, undeleted, of a
-- store that is not deleted), kept in step by triggers in the same
-- transaction as every change. The outbox and its sync worker go away.
DROP TRIGGER IF EXISTS product_search_outbox ON product;
--> statement-breakpoint
DROP TRIGGER IF EXISTS product_category_search_outbox ON product_category;
--> statement-breakpoint
DROP TRIGGER IF EXISTS store_search_outbox ON store;
--> statement-breakpoint
DROP FUNCTION IF EXISTS search_outbox_product();
--> statement-breakpoint
DROP FUNCTION IF EXISTS search_outbox_product_category();
--> statement-breakpoint
DROP FUNCTION IF EXISTS search_outbox_store();
--> statement-breakpoint
DROP TABLE "search_outbox" CASCADE;
--> statement-breakpoint
-- Both extensions are trusted: the database owner can create them, also on
-- managed Postgres such as Neon.
CREATE EXTENSION IF NOT EXISTS unaccent;
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS fuzzystrmatch;
--> statement-breakpoint
CREATE TABLE "product_search" (
	"product_id" text PRIMARY KEY NOT NULL,
	"store_id" text NOT NULL,
	"store_name" varchar(150) NOT NULL,
	"store_slug" varchar(180) NOT NULL,
	"store_category_id" text,
	"category_id" text,
	"category_name" varchar(100),
	"name" varchar(200) NOT NULL,
	"name_sort" text NOT NULL,
	"description" text,
	"sku" varchar(100),
	"price" numeric(12, 2),
	"currency" varchar(3),
	"image_url" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"document" "tsvector" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "search_word" (
	"word" text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
ALTER TABLE "product_search" ADD CONSTRAINT "product_search_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_search_document_idx" ON "product_search" USING gin ("document");--> statement-breakpoint
CREATE INDEX "product_search_store_id_idx" ON "product_search" USING btree ("store_id","name_sort");--> statement-breakpoint
CREATE INDEX "product_search_category_name_idx" ON "product_search" USING btree ("category_name");--> statement-breakpoint
CREATE INDEX "product_search_store_category_id_idx" ON "product_search" USING btree ("store_category_id");
--> statement-breakpoint
-- Lowercase words without accents, one space apart: "Café-Helado Ñ" becomes
-- "cafe helado n". Documents and queries both go through it, so accents,
-- case and punctuation never matter.
CREATE FUNCTION search_text(value text) RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT btrim(regexp_replace(
    lower(unaccent(coalesce(value, ''))), '[^a-z0-9]+', ' ', 'g'
  ))
$$;
--> statement-breakpoint
-- Spanish stems ("camisas" -> "camis") plus the plain words, for prefix and
-- typo matches. Earlier fields weigh more: name (A), category and SKU (B),
-- store (C), description (D).
CREATE FUNCTION search_document(
  name text, category text, sku text, store text, description text
) RETURNS tsvector
LANGUAGE sql STABLE AS $$
  SELECT
    setweight(to_tsvector('spanish', search_text(name))
      || to_tsvector('simple', search_text(name)), 'A')
    || setweight(to_tsvector('spanish', search_text(category))
      || to_tsvector('simple', search_text(category))
      || to_tsvector('simple', search_text(sku)), 'B')
    || setweight(to_tsvector('simple', search_text(store)), 'C')
    || setweight(to_tsvector('spanish', search_text(description))
      || to_tsvector('simple', search_text(description)), 'D')
$$;
--> statement-breakpoint
-- Rewrites the search rows of `ids`: public products are inserted or
-- updated, and every other id (draft, archived, deleted, in a deleted store,
-- or gone) is removed. Upserts, so concurrent refreshes never collide.
CREATE FUNCTION refresh_product_search(ids text[]) RETURNS void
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
CREATE FUNCTION product_search_on_insert() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM refresh_product_search(ARRAY(SELECT id FROM new_rows));
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION product_search_on_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM refresh_product_search(ARRAY(
    SELECT id FROM new_rows UNION SELECT id FROM old_rows
  ));
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION product_search_on_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM product_search WHERE product_id IN (SELECT id FROM old_rows);
  RETURN NULL;
END;
$$;
--> statement-breakpoint
-- Statement triggers: an import that writes 1,000 products refreshes them in
-- one pass instead of 1,000.
CREATE TRIGGER product_search_insert
AFTER INSERT ON product
REFERENCING NEW TABLE AS new_rows
FOR EACH STATEMENT EXECUTE FUNCTION product_search_on_insert();
--> statement-breakpoint
CREATE TRIGGER product_search_update
AFTER UPDATE ON product
REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
FOR EACH STATEMENT EXECUTE FUNCTION product_search_on_update();
--> statement-breakpoint
CREATE TRIGGER product_search_delete
AFTER DELETE ON product
REFERENCING OLD TABLE AS old_rows
FOR EACH STATEMENT EXECUTE FUNCTION product_search_on_delete();
--> statement-breakpoint
CREATE FUNCTION product_search_category() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM refresh_product_search(ARRAY(
    SELECT id FROM product WHERE category_id = NEW.id
  ));
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER product_category_search
AFTER UPDATE ON product_category
FOR EACH ROW
WHEN (
  OLD.name IS DISTINCT FROM NEW.name
  OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at
)
EXECUTE FUNCTION product_search_category();
--> statement-breakpoint
CREATE FUNCTION product_search_store() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM refresh_product_search(ARRAY(
    SELECT id FROM product WHERE store_id = NEW.id
  ));
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER store_search
AFTER UPDATE ON store
FOR EACH ROW
WHEN (
  OLD.name IS DISTINCT FROM NEW.name
  OR OLD.slug IS DISTINCT FROM NEW.slug
  OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at
  OR OLD.category_id IS DISTINCT FROM NEW.category_id
)
EXECUTE FUNCTION product_search_store();
--> statement-breakpoint
-- True when `word` is `typed` with two neighbouring letters swapped.
CREATE FUNCTION search_is_transposition(typed text, word text) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT length(typed) = length(word) AND typed <> word AND EXISTS (
    SELECT 1 FROM generate_series(1, length(typed) - 1) AS i
    WHERE overlay(typed PLACING substr(typed, i + 1, 1) || substr(typed, i, 1)
      FROM i FOR 2) = word
  )
$$;
--> statement-breakpoint
-- Typo tolerance like Meilisearch's defaults: no typo under 5 letters, one
-- typo (a wrong, missing, extra or swapped letter) from 5, two from 9.
CREATE FUNCTION search_within_typos(typed text, word text) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN length(typed) < 5 THEN false
    WHEN length(typed) < 9 THEN
      levenshtein_less_equal(typed, word, 1) <= 1
      OR search_is_transposition(typed, word)
    ELSE levenshtein_less_equal(typed, word, 2) <= 2
  END
$$;
--> statement-breakpoint
-- The full-text query for what a visitor typed, or null when nothing is
-- left to search. Every word must match, as a prefix ("cami" finds
-- "camisa"), by its Spanish stem ("zapatos" finds "zapato") or as a known
-- word within its typo allowance ("fersa" finds "fresa"). Spanish stop
-- words ("de", "la") are skipped unless the query holds nothing else.
CREATE FUNCTION product_search_query(q text) RETURNS tsquery
LANGUAGE plpgsql STABLE AS $$
DECLARE
  words text[];
  kept text[];
  typed text;
  stem text;
  near text;
  term tsquery;
  result tsquery;
BEGIN
  words := ARRAY(
    SELECT DISTINCT w FROM regexp_split_to_table(search_text(q), ' ') AS w
    WHERE w <> ''
  );
  kept := ARRAY(
    SELECT w FROM unnest(words) AS w
    WHERE cardinality(ts_lexize('spanish_stem', w)) > 0
  );
  IF cardinality(kept) = 0 THEN
    kept := words;
  END IF;

  FOREACH typed IN ARRAY kept LOOP
    term := to_tsquery('simple', typed || ':*');
    stem := (ts_lexize('spanish_stem', typed))[1];
    IF stem IS NOT NULL AND stem <> typed THEN
      term := term || to_tsquery('simple', stem);
    END IF;
    IF length(typed) >= 5 THEN
      FOR near IN
        SELECT sw.word FROM search_word sw
        WHERE length(sw.word) BETWEEN length(typed) - 2 AND length(typed) + 2
          AND sw.word <> typed
          AND search_within_typos(typed, sw.word)
        ORDER BY levenshtein(typed, sw.word), sw.word
        LIMIT 20
      LOOP
        term := term || to_tsquery('simple', near);
      END LOOP;
    END IF;
    result := CASE WHEN result IS NULL THEN term ELSE result && term END;
  END LOOP;
  RETURN result;
END;
$$;
--> statement-breakpoint
-- Products that existed before: fill the table once.
SELECT refresh_product_search(ARRAY(SELECT id FROM product));
