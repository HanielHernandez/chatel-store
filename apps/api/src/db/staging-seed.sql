-- Fake data for the staging database (Neon branch "staging"). Never run it
-- on production: the first statement stops unless the database is marked
-- as staging (see README, "Staging").
--
-- The branch is created schema-only from production, so it has every table
-- but no rows: this file puts back the rows that migrations insert (plan,
-- site notice and slides) and adds demo users, stores and products. Every
-- email ends in @staging.chatelmarket.com, so none is a real person.
--
-- Users have no password and no mailbox. To reset one, set EMAIL_REDIRECT_TO
-- on chatel-api-staging for a moment so the reset link reaches you.
--
-- Ids are fixed UUIDs (the API validates store, category and product ids as
-- UUIDs). Safe to run again: every insert skips rows that already exist.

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
  ('4a6e6671-c10e-5923-be1c-ca157d65569e', 'Staging', 'Entorno de pruebas', 'Tiendas y productos ficticios para probar antes de producción.', '/stores', 'Explorar tiendas', 0),
  ('12426b45-639b-5c0b-8626-b81579b0dc1f', 'Moda', 'Tienda Demo Moda', 'Ropa de prueba con variantes y stock.', '/stores', 'Explorar tiendas', 1)
ON CONFLICT DO NOTHING;

-- Store categories, as `pnpm db:seed` creates them.
INSERT INTO "category" ("id", "name", "sort_order")
VALUES
  ('c778db8d-4db8-54e0-9576-fc88e646c586', 'Moda', 0),
  ('1a7d48dc-f597-5465-806d-209f85afb776', 'Belleza', 1),
  ('51a3f88c-d20c-5966-b74d-f485cd5c5543', 'Hogar', 2),
  ('7b132ada-def6-5c3d-88a3-4b33fa160288', 'Papelería', 3),
  ('dcec9a12-770f-5465-b277-d7e54e94cf8c', 'Alimentos', 4),
  ('cc8aa0c3-6d6b-5077-b9ef-f914073d6348', 'Tecnología', 5),
  ('789e95ee-9a09-580f-b927-eac4e66fb204', 'Servicios', 6)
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
  ('63b2263d-005a-57bf-a8ae-12fdbda5ecf1', 'Tienda Demo Moda', 'tienda-demo-moda', 'Tienda ficticia de staging.', '+505 0000 0001', '+505 0000 0001', 'duena.moda@staging.chatelmarket.com', 'Altamira, Managua', 'Managua', 12.1150000, -86.2680000, 'NIO', 'ACTIVE', 'c778db8d-4db8-54e0-9576-fc88e646c586', 'staging-owner-1', 0),
  ('49e203c5-3f92-52fa-a974-f24055d98c46', 'Repostería Demo', 'reposteria-demo', 'Tienda ficticia de staging.', '+505 0000 0002', '+505 0000 0002', 'dueno.reposteria@staging.chatelmarket.com', 'Centro, León', 'León', 12.4350000, -86.8780000, 'NIO', 'ACTIVE', 'dcec9a12-770f-5465-b277-d7e54e94cf8c', 'staging-owner-2', 1)
ON CONFLICT DO NOTHING;

INSERT INTO "product_category" ("id", "store_id", "name", "sort_order")
VALUES
  ('3772bcb9-25b1-58ed-b6b9-ea7817a5f77a', '63b2263d-005a-57bf-a8ae-12fdbda5ecf1', 'Blusas', 0),
  ('505b9f86-078e-556c-b98e-96a266ce1843', '63b2263d-005a-57bf-a8ae-12fdbda5ecf1', 'Pantalones', 1),
  ('6839d995-303e-5021-a3d3-8d833a9942e0', '49e203c5-3f92-52fa-a974-f24055d98c46', 'Pasteles', 0),
  ('c57896d5-091d-5139-9cfc-de3de31efeab', '49e203c5-3f92-52fa-a974-f24055d98c46', 'Galletas', 1)
ON CONFLICT DO NOTHING;

INSERT INTO "product" ("id", "store_id", "name", "description", "price", "currency", "sku", "stock", "category_id", "status")
VALUES
  ('dee84379-b3ff-599d-ab72-0b239e334737', '63b2263d-005a-57bf-a8ae-12fdbda5ecf1', 'Blusa de lino', 'Producto de prueba.', 650, 'NIO', 'DEMO-001', 10, '3772bcb9-25b1-58ed-b6b9-ea7817a5f77a', 'ACTIVE'),
  ('f41e0439-1be4-51a5-86ef-078bd45e7ede', '63b2263d-005a-57bf-a8ae-12fdbda5ecf1', 'Blusa estampada', 'Producto de prueba.', 520, 'NIO', 'DEMO-002', 0, '3772bcb9-25b1-58ed-b6b9-ea7817a5f77a', 'ACTIVE'),
  ('48f4e516-946b-5ac4-86d2-94abb4ba5e68', '63b2263d-005a-57bf-a8ae-12fdbda5ecf1', 'Pantalón de manta', 'Producto de prueba.', 890, 'NIO', 'DEMO-003', NULL, '505b9f86-078e-556c-b98e-96a266ce1843', 'ACTIVE'),
  ('9b4a11ba-a230-5f26-a733-e9edf6406990', '49e203c5-3f92-52fa-a974-f24055d98c46', 'Pastel tres leches', 'Producto de prueba.', 450, 'NIO', 'DEMO-101', NULL, '6839d995-303e-5021-a3d3-8d833a9942e0', 'ACTIVE'),
  ('f1c3272e-32f9-543d-bd9e-dbcb7be2510b', '49e203c5-3f92-52fa-a974-f24055d98c46', 'Galletas de avena (docena)', 'Producto de prueba.', 180, 'NIO', 'DEMO-102', 25, 'c57896d5-091d-5139-9cfc-de3de31efeab', 'ACTIVE'),
  ('880ece40-e8f7-5e87-ab90-66486ccb5254', '49e203c5-3f92-52fa-a974-f24055d98c46', 'Pastel de chocolate', 'Producto en borrador.', 500, 'NIO', 'DEMO-103', NULL, '6839d995-303e-5021-a3d3-8d833a9942e0', 'DRAFT')
ON CONFLICT DO NOTHING;

INSERT INTO "product_variant" ("id", "product_id", "name", "price", "stock", "position")
VALUES
  ('41c76cb0-1c5e-53c9-ae01-8b2f0e8492da', 'dee84379-b3ff-599d-ab72-0b239e334737', 'Talla S', NULL, 4, 0),
  ('0b63fdfa-8bd4-57d2-b78b-0fa60559eccb', 'dee84379-b3ff-599d-ab72-0b239e334737', 'Talla M', NULL, 4, 1),
  ('07906ca1-96f2-57c9-a255-9cf27c52c8dc', 'dee84379-b3ff-599d-ab72-0b239e334737', 'Talla L', 700, 2, 2)
ON CONFLICT DO NOTHING;
