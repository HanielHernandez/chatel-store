-- Fake data for the staging database (Neon branch "staging"). Never run it
-- on production: the first statement stops unless the database is marked
-- as staging (see README, "Staging").
--
-- The branch is created schema-only from production, so it has every table
-- but no rows: this file puts back the rows that migrations insert (plan,
-- site notice and slides) and adds demo users, stores and products. Every
-- email ends in @staging.chatelmarket.com, so none is a real person.
--
-- Users have no password. Use "Olvidé mi contraseña": in staging every
-- email goes to EMAIL_REDIRECT_TO, so the reset link arrives there.
--
-- Safe to run again: every insert skips rows that already exist.

DO $$
BEGIN
  IF shobj_description((SELECT oid FROM pg_database WHERE datname = current_database()), 'pg_database')
     IS DISTINCT FROM 'chatel-environment=staging' THEN
    RAISE EXCEPTION 'Esta base no está marcada como staging (COMMENT ON DATABASE). No se cargó nada.';
  END IF;
END $$;

-- Rows that migrations 0026 and 0030 insert, which a schema-only branch lacks.
INSERT INTO "plan" ("id", "name", "price", "discount_price", "currency", "max_products", "max_images_per_product", "max_variants_per_product", "max_storage_mb", "max_imports_per_month", "active", "is_default", "sort_order")
VALUES ('pro', 'Pro', 200, 150, 'NIO', 200, 5, 20, 1024, 5, true, true, 0)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "site_notice" ("id", "message", "visible")
VALUES ('main', 'STAGING: datos de prueba. Nada de lo que hagás aquí llega a clientes reales.', true)
ON CONFLICT DO NOTHING;

INSERT INTO "site_banner" ("id", "kicker", "title", "text", "link_url", "link_label", "sort_order")
VALUES
  ('staging-banner-1', 'Staging', 'Entorno de pruebas', 'Tiendas y productos ficticios para probar antes de producción.', '/stores', 'Explorar tiendas', 0),
  ('staging-banner-2', 'Moda', 'Tienda Demo Moda', 'Ropa de prueba con variantes y stock.', '/stores', 'Explorar tiendas', 1)
ON CONFLICT DO NOTHING;

-- Store categories, as `pnpm db:seed` creates them.
INSERT INTO "category" ("id", "name", "sort_order")
VALUES
  ('staging-cat-moda', 'Moda', 0),
  ('staging-cat-belleza', 'Belleza', 1),
  ('staging-cat-hogar', 'Hogar', 2),
  ('staging-cat-papeleria', 'Papelería', 3),
  ('staging-cat-alimentos', 'Alimentos', 4),
  ('staging-cat-tecnologia', 'Tecnología', 5),
  ('staging-cat-servicios', 'Servicios', 6)
ON CONFLICT DO NOTHING;

-- Users. No account rows: set a password with "Olvidé mi contraseña".
INSERT INTO "user" ("id", "name", "email", "email_verified", "role")
VALUES
  ('staging-admin', 'Admin Staging', 'admin@staging.chatelmarket.com', true, 'SUPER_ADMIN'),
  ('staging-owner-1', 'Dueña Demo Moda', 'duena.moda@staging.chatelmarket.com', true, 'BUSINESS_OWNER'),
  ('staging-owner-2', 'Dueño Demo Repostería', 'dueno.reposteria@staging.chatelmarket.com', true, 'BUSINESS_OWNER'),
  ('staging-customer-1', 'Cliente Demo', 'cliente@staging.chatelmarket.com', true, 'CUSTOMER')
ON CONFLICT DO NOTHING;

INSERT INTO "owner_subscription" ("user_id", "plan_id", "price", "currency", "paid_until")
VALUES
  ('staging-owner-1', 'pro', 150, 'NIO', now() + interval '1 year'),
  ('staging-owner-2', 'pro', 150, 'NIO', now() + interval '1 year')
ON CONFLICT DO NOTHING;

INSERT INTO "store" ("id", "name", "slug", "description", "phone", "whatsapp", "email", "address", "city", "latitude", "longitude", "currency", "status", "category_id", "owner_user_id", "sort_order")
VALUES
  ('staging-store-1', 'Tienda Demo Moda', 'tienda-demo-moda', 'Tienda ficticia de staging.', '+505 0000 0001', '+505 0000 0001', 'duena.moda@staging.chatelmarket.com', 'Altamira, Managua', 'Managua', 12.1150000, -86.2680000, 'NIO', 'ACTIVE', 'staging-cat-moda', 'staging-owner-1', 0),
  ('staging-store-2', 'Repostería Demo', 'reposteria-demo', 'Tienda ficticia de staging.', '+505 0000 0002', '+505 0000 0002', 'dueno.reposteria@staging.chatelmarket.com', 'Centro, León', 'León', 12.4350000, -86.8780000, 'NIO', 'ACTIVE', 'staging-cat-alimentos', 'staging-owner-2', 1)
ON CONFLICT DO NOTHING;

INSERT INTO "product_category" ("id", "store_id", "name", "sort_order")
VALUES
  ('staging-pc-1', 'staging-store-1', 'Blusas', 0),
  ('staging-pc-2', 'staging-store-1', 'Pantalones', 1),
  ('staging-pc-3', 'staging-store-2', 'Pasteles', 0),
  ('staging-pc-4', 'staging-store-2', 'Galletas', 1)
ON CONFLICT DO NOTHING;

INSERT INTO "product" ("id", "store_id", "name", "description", "price", "currency", "sku", "stock", "category_id", "status")
VALUES
  ('staging-p-1', 'staging-store-1', 'Blusa de lino', 'Producto de prueba.', 650, 'NIO', 'DEMO-001', 10, 'staging-pc-1', 'ACTIVE'),
  ('staging-p-2', 'staging-store-1', 'Blusa estampada', 'Producto de prueba.', 520, 'NIO', 'DEMO-002', 0, 'staging-pc-1', 'ACTIVE'),
  ('staging-p-3', 'staging-store-1', 'Pantalón de manta', 'Producto de prueba.', 890, 'NIO', 'DEMO-003', NULL, 'staging-pc-2', 'ACTIVE'),
  ('staging-p-4', 'staging-store-2', 'Pastel tres leches', 'Producto de prueba.', 450, 'NIO', 'DEMO-101', NULL, 'staging-pc-3', 'ACTIVE'),
  ('staging-p-5', 'staging-store-2', 'Galletas de avena (docena)', 'Producto de prueba.', 180, 'NIO', 'DEMO-102', 25, 'staging-pc-4', 'ACTIVE'),
  ('staging-p-6', 'staging-store-2', 'Pastel de chocolate', 'Producto en borrador.', 500, 'NIO', 'DEMO-103', NULL, 'staging-pc-3', 'DRAFT')
ON CONFLICT DO NOTHING;

INSERT INTO "product_variant" ("id", "product_id", "name", "price", "stock", "position")
VALUES
  ('staging-v-1', 'staging-p-1', 'Talla S', NULL, 4, 0),
  ('staging-v-2', 'staging-p-1', 'Talla M', NULL, 4, 1),
  ('staging-v-3', 'staging-p-1', 'Talla L', 700, 2, 2)
ON CONFLICT DO NOTHING;
