# Graph Report - chatel  (2026-12-10)

## Corpus Check
- 233 files · ~97,161 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 10 file(s) not represented in the graph (top: (none) 4, .csv 3, .example 2)

## Summary
- 1485 nodes · 3889 edges · 68 communities (58 shown, 10 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 50 edges (avg confidence: 0.86)
- Token cost: 258,243 input · 0 output

## Community Hubs (Navigation)
- Import Review Pages
- AI & Sheet Extraction
- Dashboard Shell & Orders
- Product Form & Uploader
- Dashboard Settings Pages
- Web Dependencies
- Store Repository
- Store Profile & Hours UI
- Marketplace Pages & Auth Forms
- HTTP & Session Middleware
- Import Repository
- Import File Detection
- Store Details & Invites UI
- Categories Module
- Customer Mockups
- Auth Config & Roles
- Store Schemas
- Store Creation Form
- Biome Config
- Role Assignment Guard
- Import Processing
- Catalog Importer Docs
- Root Package
- Image Uploads
- Import Review & Confirm
- Products Service
- Owner Onboarding UI
- Root & Marketplace Layouts
- shadcn Config
- API Dependencies
- Owner Invites & Errors
- Order & Admin Mockups
- Imports Integration Tests
- Web TS Config
- Docker Postgres
- API Dev Dependencies
- Import Tables Schema
- Import Queue
- Catalog Schema
- Private File Storage
- Product Schemas
- Catalog Integration Tests
- API TS Config
- Import Pipeline Docs
- Import Processing Tests
- Auth Tables Schema
- Opening Hours
- Import Unit Tests
- Product List & Dropzone
- API Scripts
- Store Products Tests
- Architecture Decisions
- Auth Tests
- Import Review Tests
- Owner Onboarding Tests
- Toggle UI Components
- pnpm Workspace
- Local Disk Storage
- Import Processor Deps
- PrivateFileStorage Interface
- Auth & Invites Docs
- Leaflet Marker Assets
- API Design Principles
- Next.js Logos
- File Icon
- Globe Icon
- Window Icon
- Opening Hours Docs

## God Nodes (most connected - your core abstractions)
1. `ApiError` - 62 edges
2. `Button()` - 48 edges
3. `react` - 44 edges
4. `next` - 42 edges
5. `buttonVariants` - 32 edges
6. `apiRequest()` - 32 edges
7. `ImportUploader()` - 29 edges
8. `OwnerOnboarding()` - 27 edges
9. `Input()` - 27 edges
10. `Label()` - 27 edges

## Surprising Connections (you probably didn't know these)
- `Chatel mockups gallery` --conceptually_related_to--> `Chatel (local commerce marketplace, Nicaragua)`  [INFERRED]
  docs/mockups/index.html → AGENTS.md
- `create-next-app boilerplate README` --conceptually_related_to--> `Next.js App Router web frontend`  [INFERRED]
  apps/web/README.md → AGENTS.md
- `imageKind()` --calls--> `ApiError`  [EXTRACTED]
  apps/api/src/modules/uploads/routes.ts → apps/api/src/http/errors.ts
- `build()` --calls--> `buildItems()`  [EXTRACTED]
  apps/api/test/import-default-currency.test.ts → apps/api/src/modules/imports/process.ts
- `processButton()` --calls--> `Button()`  [EXTRACTED]
  apps/web/components/import-job.tsx → apps/web/components/ui/button.tsx

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Catalog import pipeline: upload, process, review, confirm** — readme_imports_api, agents_importqueue, agents_import_processing, agents_extractproductsfromimage, agents_extractproductsfromsheet, agents_review_endpoints, readme_import_confirm [EXTRACTED 1.00]
- **Import data model (jobs, items, products, schema)** — agents_import_jobs_table, agents_import_items_table, agents_product_table, agents_productimportschema [INFERRED 0.85]
- **Customer Discovery-to-Order-Request Flow** — docs_mockups_01_landing_landing_page, docs_mockups_04_producto_product_page, docs_mockups_05_carrito_cart_page, docs_mockups_05_carrito_enviar_pedido [INFERRED 0.85]
- **Merchant-Confirmed Orders, No Payment Processing or Commission** — docs_mockups_01_landing_business_confirms_order, docs_mockups_04_producto_no_payment_processing, docs_mockups_05_carrito_cart_grouped_by_store, docs_mockups_03_registro_basic_plan [INFERRED 0.75]
- **Admin Console Screens Linked by Sidebar** — docs_mockups_07_admin_inicio_admin_sidebar, docs_mockups_07_admin_inicio_admin_summary_screen, docs_mockups_08_admin_tiendas_admin_stores_screen, docs_mockups_09_admin_pedidos_admin_orders_screen, docs_mockups_10_admin_moderacion_product_moderation_screen [EXTRACTED 1.00]
- **Store-Confirmed Order Flow Without Platform Payment** — docs_mockups_06_pedido_order_status_timeline, docs_mockups_06_pedido_whats_next_panel, docs_mockups_09_admin_pedidos_no_payment_collection_principle, docs_mockups_09_admin_pedidos_orders_table [INFERRED 0.85]
- **Leaflet Map Marker Asset Set** — apps_web_public_leaflet_marker_icon_marker_icon, apps_web_public_leaflet_marker_icon_2x_marker_icon_2x, apps_web_public_leaflet_marker_shadow_marker_shadow [INFERRED 0.95]
- **Next.js Scaffold Default Public Assets** — apps_web_public_file_file_icon, apps_web_public_globe_globe_icon, apps_web_public_next_next_js_logo, apps_web_public_vercel_vercel_logo, apps_web_public_window_window_icon [INFERRED 0.85]

## Communities (68 total, 10 thin omitted)

### Community 0 - "Import Review Pages"
Cohesion: 0.05
Nodes (76): ImportJobPage(), metadata, ImportProductsPage(), metadata, metadata, StoresPage(), ImportJobView(), processButton() (+68 more)

### Community 1 - "AI & Sheet Extraction"
Cohesion: 0.05
Nodes (61): Currency, bytesToBase64(), AiEnv, createAnthropicClient(), AiErrorCode, AiExtractionError, toAiExtractionError(), extractionPrompt (+53 more)

### Community 2 - "Dashboard Shell & Orders"
Cohesion: 0.06
Nodes (45): DashboardLayout(), metadata, OrdersPage(), NewStoreLayout(), AccountMenu(), CustomerOrders(), adminItems, adminOnlyPaths (+37 more)

### Community 3 - "Product Form & Uploader"
Cohesion: 0.08
Nodes (53): metadata, NewProductPage(), EditProductPage(), metadata, PendingUpload, uploadStateLabel, BackToProducts(), EditProductView() (+45 more)

### Community 4 - "Dashboard Settings Pages"
Cohesion: 0.12
Nodes (31): BannersPage(), metadata, DashboardPage(), metadata, metadata, ProfilePage(), metadata, UsersPage() (+23 more)

### Community 5 - "Web Dependencies"
Cohesion: 0.06
Nodes (43): dependencies, @base-ui/react@^1.9.0, class-variance-authority@^0.7.1, cn@^0.5.2, leaflet@1.9.4, lucide-react@^1.79.0, next@16.4.6, react@19.3.0 (+35 more)

### Community 6 - "Store Repository"
Cohesion: 0.12
Nodes (35): isUniqueViolation(), randomPassword(), deleteStore(), deleteUser(), findActiveStoreBySlug(), findUserAccount(), insertStore(), listStores() (+27 more)

### Community 7 - "Store Profile & Hours UI"
Cohesion: 0.12
Nodes (33): EmptyProducts(), OpeningHoursEditor(), contactHref(), Detail(), ImageEditButton(), nowInStore(), OpeningHoursList(), statusLabels (+25 more)

### Community 8 - "Marketplace Pages & Auth Forms"
Cohesion: 0.14
Nodes (26): ForgotPasswordForm(), onSubmit(), HeroCarousel(), slides, LoginForm(), onSubmit(), ResetPasswordForm(), onSubmit() (+18 more)

### Community 9 - "HTTP & Session Middleware"
Cohesion: 0.17
Nodes (22): authenticate, requireUser(), idParamSchema, listQuerySchema, ErrorBody, errorBody(), ok(), validate() (+14 more)

### Community 10 - "Import Repository"
Cohesion: 0.09
Nodes (34): Page, deleteJob(), findJob(), findMatchedProducts(), ImportItemRow, listItems(), listJobsByUser(), MatchedProductSummary (+26 more)

### Community 11 - "Import File Detection"
Cohesion: 0.10
Nodes (33): ascii(), baseName(), contains(), declaredImageType(), DetectedImportFile, detectImportFile(), displayFilename(), fileExtension() (+25 more)

### Community 12 - "Store Details & Invites UI"
Cohesion: 0.12
Nodes (26): metadata, StoreDetailsPage(), InviteOwnerDialog(), onSubmit(), blankToNull(), Field(), FormActions(), messageFrom() (+18 more)

### Community 13 - "Categories Module"
Cohesion: 0.14
Nodes (26): db, categories, stores, ListQuery, CategoryRow, findActiveCategory(), findActiveCategoryByName(), insertCategory() (+18 more)

### Community 14 - "Customer Mockups"
Cohesion: 0.09
Nodes (26): Chatel Brand Palette (#F47735 orange, #263A35 green, #FFB15C, #FFF7EF cream; Georgia + Segoe UI), Categories Grid (Moda, Belleza, Hogar, Papeleria, Alimentos, Tecnologia, Servicios), Products to Discover Grid, Featured Stores Section, Header Search Bar (products, stores, categories), Hero: Descubri. Elegi. Compra., Landing Page Mockup, Launch Pricing Banner (free launch, then C$50/month, no per-order commission) (+18 more)

### Community 15 - "Auth Config & Roles"
Cohesion: 0.13
Nodes (16): auth, ac, adminRole, businessOwnerRole, customerRole, statement, superAdminRole, Env (+8 more)

### Community 16 - "Store Schemas"
Cohesion: 0.08
Nodes (24): address, categoryId, coverImageUrl, CreateStoreInput, createStoreSchema, description, email, latitude (+16 more)

### Community 17 - "Store Creation Form"
Cohesion: 0.14
Nodes (20): metadata, NewStorePage(), Field(), statuses, StoreForm(), onSubmit(), MapClick(), MapHandle() (+12 more)

### Community 18 - "Biome Config"
Cohesion: 0.08
Nodes (25): source, assist, actions, next, react, files, ignoreUnknown, includes (+17 more)

### Community 19 - "Role Assignment Guard"
Cohesion: 0.19
Nodes (20): accountManagementPaths, guardRoleAssignment, readRecord(), readRoleList(), roleAssignmentPaths, rolesRequested(), SessionUser, canAssignRole() (+12 more)

### Community 20 - "Import Processing"
Cohesion: 0.14
Nodes (22): ImportColumnMapping, SheetExtraction, Candidate, createImportJobHandler(), defaultImportCurrency, extract(), Extraction, failureMessage() (+14 more)

### Community 21 - "Catalog Importer Docs"
Cohesion: 0.09
Nodes (23): Catalog Importer (first vertical slice), Chatel (local commerce marketplace, Nicaragua), checkImportItem, File storage abstraction (local disk / Cloudflare R2), import_items table, import_jobs table, 20 imports per user per 24h (advisory lock), Import job status lifecycle (+15 more)

### Community 22 - "Root Package"
Cohesion: 0.09
Nodes (23): devDependencies, @biomejs/biome@2.6.9, engines, node, name, packageManager, private, scripts (+15 more)

### Community 23 - "Image Uploads"
Cohesion: 0.15
Nodes (18): AuthUser, ImageKind, imageKinds, imageObjectKey(), InspectedImage, inspectImage(), maxImageBytes, productImagePrefix (+10 more)

### Community 24 - "Import Review & Confirm"
Cohesion: 0.18
Nodes (21): buildItems(), withDefaultCurrency(), confirmImport(), editImportItem(), findConflicts(), findStoreProduct(), isUniqueViolation(), lockOwnJob() (+13 more)

### Community 25 - "Products Service"
Cohesion: 0.20
Nodes (22): findProduct(), insertProduct(), listProductImages(), replaceImages(), skuTaken(), softDeleteProduct(), updateProductRow(), checkImageUrls() (+14 more)

### Community 26 - "Owner Onboarding UI"
Cohesion: 0.15
Nodes (17): metadata, OnboardingPage(), OwnerOnboarding(), createAccount(), finish(), steps, CategoryRecord, CreateStoreInput (+9 more)

### Community 27 - "Root & Marketplace Layouts"
Cohesion: 0.17
Nodes (15): geistMono, geistSans, metadata, RootLayout(), MarketplaceLayout(), metadata, StorePage(), StoreRoute() (+7 more)

### Community 28 - "shadcn Config"
Cohesion: 0.09
Nodes (21): aliases, components, hooks, lib, ui, utils, iconLibrary, menuAccent (+13 more)

### Community 29 - "API Dependencies"
Cohesion: 0.10
Nodes (21): dependencies, @anthropic-ai/sdk@1.18.0, @aws-sdk/client-s3@3.1177.0, @aws-sdk/s3-request-presigner@3.1177.0, better-auth@1.7.28, @better-auth/drizzle-adapter@1.7.28, drizzle-orm@0.45.4, hono@4.13.22 (+13 more)

### Community 30 - "Owner Invites & Errors"
Cohesion: 0.23
Nodes (14): ApiError, acceptOwnerInvite(), accountName(), inviteOwner(), createOwnerInviteToken(), inviteLifetimeMs, InvitePayload, readOwnerInviteToken() (+6 more)

### Community 31 - "Order & Admin Mockups"
Cohesion: 0.12
Nodes (18): Order Detail Screen (Pedido CH-1042), Order Status Timeline (Enviado, En revision, Confirmado, Listo/envio), Order Summary (store items and total confirmed by store), Escribir por WhatsApp Button, Admin Sidebar Navigation (Resumen, Tiendas, Pedidos, Moderacion), Admin Summary Screen (Resumen), Admin KPI Cards (active stores, orders to confirm, products in review, searches today), Recent Orders Table (Pedidos recientes) (+10 more)

### Community 32 - "Imports Integration Tests"
Cohesion: 0.11
Nodes (8): account(), bucket, csv, ImportJobMessage, png, sessionCookie(), uploadsDir, xlsx

### Community 33 - "Web TS Config"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 34 - "Docker Postgres"
Cohesion: 0.11
Nodes (18): POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, interval, retries, test, timeout, name (+10 more)

### Community 35 - "API Dev Dependencies"
Cohesion: 0.15
Nodes (17): devDependencies, auth@1.7.28, drizzle-kit@0.31.11, tsx@4.23.15, @types/node@26.6.10, @types/pg@8.23.1, typescript@7.0.2, @types/node (+9 more)

### Community 36 - "Import Tables Schema"
Cohesion: 0.15
Nodes (16): ImportConfirmResult, ImportItemAction, importItemActions, ImportItemError, importItems, ImportJobKind, importJobs, ImportJobStatus (+8 more)

### Community 37 - "Import Queue"
Cohesion: 0.15
Nodes (11): app, importJobKinds, ImportJobContext, ImportJobHandler, ImportJobMessage, importJobMessageSchema, ImportJobResult, ImportQueue (+3 more)

### Community 38 - "Catalog Schema"
Cohesion: 0.16
Nodes (14): currencies, maxProductImages, productImages, products, ProductStatus, productStatuses, ScheduleGroup, StoreStatus (+6 more)

### Community 39 - "Private File Storage"
Cohesion: 0.23
Nodes (7): assertSafeKey(), DirectUploadStorage, importImageStorage(), importStorageFor(), privateStorage(), r2PrivateStorage(), storageFailed()

### Community 40 - "Product Schemas"
Cohesion: 0.13
Nodes (12): CreateProductInput, createProductSchema, editableProductFields, ListStoreProductsQuery, listStoreProductsQuerySchema, ProductDetailResponse, productFields, productImagesField (+4 more)

### Community 41 - "Catalog Integration Tests"
Cohesion: 0.17
Nodes (12): CategoryBody, categoryIds, createAccount(), emails, listAll(), ListBody, send(), sessionCookie() (+4 more)

### Community 42 - "API TS Config"
Cohesion: 0.14
Nodes (13): compilerOptions, jsx, jsxImportSource, module, outDir, rootDir, skipLibCheck, strict (+5 more)

### Community 43 - "Import Pipeline Docs"
Cohesion: 0.17
Nodes (10): AI extraction provider adapter, AiExtractionError, buildItems, extractProductsFromImage, extractProductsFromSheet, Import processing (process.ts), ImportQueue (in-process), SheetJS (from CDN tarball) (+2 more)

### Community 44 - "Import Processing Tests"
Cohesion: 0.15
Nodes (6): ColumnMapping, env, files, ImportJobMessage, png, storage

### Community 45 - "Auth Tables Schema"
Cohesion: 0.18
Nodes (8): account, accountRelations, session, sessionRelations, user, userRelations, verification, drizzle-orm

### Community 46 - "Opening Hours"
Cohesion: 0.27
Nodes (9): OpeningHours, Weekday, weekdays, isOvernight(), minutes(), openingHoursSchema, scheduleGroupSchema, time (+1 more)

### Community 48 - "Product List & Dropzone"
Cohesion: 0.27
Nodes (6): metadata, ProductsPage(), ImageDropzone(), upload(), StoreImageKind, uploadStoreImage()

### Community 49 - "API Scripts"
Cohesion: 0.20
Nodes (10): scripts, auth:generate, build, db:generate, db:migrate, db:seed, dev, start (+2 more)

### Community 50 - "Store Products Tests"
Cohesion: 0.24
Nodes (6): account(), createProduct(), ProductBody, ProductPage, send(), sessionCookie()

### Community 51 - "Architecture Decisions"
Cohesion: 0.25
Nodes (5): Hono TypeScript API (source of truth), Next.js App Router web frontend, PostgreSQL + Drizzle ORM + Zod, create-next-app boilerplate README, Setup and pnpm scripts

### Community 52 - "Auth Tests"
Cohesion: 0.29
Nodes (3): createdEmails, sessionCookie(), signIn()

### Community 53 - "Import Review Tests"
Cohesion: 0.29
Nodes (3): account(), NewItem, sessionCookie()

### Community 54 - "Owner Onboarding Tests"
Cohesion: 0.32
Nodes (6): categoryIds, emails, send(), sessionCookie(), signIn(), stamp

### Community 55 - "Toggle UI Components"
Cohesion: 0.43
Nodes (6): ToggleGroupContext, ToggleGroupItem(), Toggle(), toggleVariants, @base-ui/react, cn

### Community 56 - "pnpm Workspace"
Cohesion: 0.25
Nodes (7): allowBuilds, esbuild, sharp, unrs-resolver, minimumReleaseAgeExclude, onlyBuiltDependencies, packages

### Community 60 - "Auth & Invites Docs"
Cohesion: 0.67
Nodes (3): Better Auth with roles SUPER_ADMIN/ADMIN/CUSTOMER/BUSINESS_OWNER, Store owner invitation (signed 24h token), Password reset flow

### Community 61 - "Leaflet Marker Assets"
Cohesion: 0.67
Nodes (3): Leaflet Blue Map Marker Icon (retina 2x), Leaflet Blue Map Marker Icon, Leaflet Map Marker Shadow

## Knowledge Gaps
- **33 isolated node(s):** `AI extraction provider adapter`, `20 imports per user per 24h (advisory lock)`, `SheetJS (from CDN tarball)`, `Seller import screens (/dashboard/products/import)`, `product-form.tsx / ImageDropzone` (+28 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 463 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **10 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `ApiError` connect `Owner Invites & Errors` to `Store Repository`, `Private File Storage`, `HTTP & Session Middleware`, `Import Repository`, `Import File Detection`, `Categories Module`, `Image Uploads`, `Import Review & Confirm`, `Products Service`?**
  _High betweenness centrality (0.027) - this node is a cross-community bridge._
- **What connects `AI extraction provider adapter`, `20 imports per user per 24h (advisory lock)`, `SheetJS (from CDN tarball)` to the rest of the system?**
  _33 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Import Review Pages` be split into smaller, more focused modules?**
  _Cohesion score 0.05030643513789581 - nodes in this community are weakly interconnected._
- **Why does `next` connect `Marketplace Pages & Auth Forms` to `Import Review Pages`, `Dashboard Shell & Orders`, `Product Form & Uploader`, `Dashboard Settings Pages`, `Web Dependencies`, `Store Profile & Hours UI`, `Store Details & Invites UI`, `Product List & Dropzone`, `Store Creation Form`, `Owner Onboarding UI`, `Root & Marketplace Layouts`?**
  _High betweenness centrality (0.018) - this node is a cross-community bridge._
- **Should `AI & Sheet Extraction` be split into smaller, more focused modules?**
  _Cohesion score 0.05042016806722689 - nodes in this community are weakly interconnected._
- **Why does `zod` connect `HTTP & Session Middleware` to `AI & Sheet Extraction`, `API Dev Dependencies`, `Import Queue`, `Product Schemas`, `Import Repository`, `Categories Module`, `Opening Hours`, `Auth Config & Roles`, `Store Schemas`, `API Dependencies`?**
  _High betweenness centrality (0.012) - this node is a cross-community bridge._
- **Should `Dashboard Shell & Orders` be split into smaller, more focused modules?**
  _Cohesion score 0.05835010060362173 - nodes in this community are weakly interconnected._