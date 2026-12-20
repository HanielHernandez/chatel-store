# Chatel — Agent Context

## Project overview

Chatel is a web-first local commerce marketplace intended to help customers discover products and local businesses in Nicaragua. Businesses should be able to maintain an organized product catalog and receive order requests from customers.

The first development focus is a **catalog importer**: a business uploads an existing product catalog as an image or PDF, Chatel extracts product information, the business reviews and corrects the results, and approved products are saved to its catalog.

The broader product may later include public storefronts, product discovery, categories, search, carts, order submission, and business dashboards. The web application is the initial client. A mobile application may be developed in the future, so backend capabilities must not be coupled to the web frontend.

## Core architectural decisions

### Backend

- Use **Hono with TypeScript** as a standalone HTTP API.
- The Hono API is the source of truth for business logic, authentication, authorization, validation, and persistence.
- Design the API to serve multiple clients: the web application now and a native mobile application in the future.
- Do not put business logic in Next.js Server Actions, Next.js Route Handlers, or React components.
- Do not make the Hono API depend on Next.js-specific request, session, or rendering behavior.
- Keep the backend deployable independently from the frontend.
- Start with a **modular monolith**. Do not introduce microservices without a demonstrated need.

### Web frontend

- Use **Next.js App Router, React, and TypeScript**.
- Treat Next.js as the web application framework, not as the backend for Chatel.
- Use the separate Hono API for all application data mutations and business operations.
- Do not use Server Actions for business operations.
- Do not create Next.js Route Handlers as duplicate business APIs.
- Use Server Components selectively for public, indexable pages where server rendering improves SEO or initial content delivery.
- Use Client Components for interactive experiences such as upload flows, editable product review tables, dashboards, forms, and other browser-driven interactions.
- Prefer a client-side data-fetching library such as TanStack Query when server state, caching, mutations, retries, and invalidation become useful. Avoid adding it before there is a concrete need.
- Keep API calls behind a small typed API client layer rather than scattering raw `fetch` calls throughout components.

Public marketplace pages (home, categories, store pages, and product pages) should be designed with SEO in mind. Authenticated dashboard pages can be primarily client-interactive. Choose rendering behavior per route rather than forcing the entire application into one rendering mode.

This Next.js version differs from older releases. Before editing `apps/web`, read the matching guide in `apps/web/node_modules/next/dist/docs/` and follow `apps/web/AGENTS.md`. `next dev` rewrites the managed block in that file.

### Database and persistence

- Use **PostgreSQL**.
- Use **Drizzle ORM** for schema definitions, typed queries, and migrations.
- Use **Zod** to validate external input and important data boundaries.
- Keep database access inside the Hono backend.
- Use migrations committed to source control. Do not rely on manual production schema changes. Each API deploy applies pending migrations before the new Worker goes live (README, "Production migrations"), so keep every migration backward compatible with the code already running.
- Use transactions for operations that must succeed or fail together, such as confirming an import and creating its products.

### Files and catalog extraction

- During local development, store uploaded files in a local uploads directory outside version control.
- Keep file storage behind an abstraction so local storage can later be replaced by object storage such as Cloudflare R2.
- Do not store image or PDF binary contents in PostgreSQL.
- Validate file size, extension, and MIME type on the server. Do not trust the browser-provided MIME type alone.
- Generate safe, unique storage names; do not use an uploaded filename as a filesystem path.
- For text-based PDFs, attempt embedded text extraction first.
- For scanned PDFs and images, use an OCR or multimodal AI provider when that phase is implemented.
- Treat AI output as untrusted, fallible input. Validate it with Zod and require human review before products are published.
- Never invent missing product names, descriptions, prices, currencies, sizes, or variants. Represent unknown values explicitly (for example, `null`) and flag them for review.
- Keep the AI provider behind an interface/adapter so the provider can be changed without rewriting the import workflow.
- Preserve the original uploaded document for review and troubleshooting, subject to a defined retention policy.

## Initial product scope

### First vertical slice: Catalog Importer

Build this workflow incrementally:

1. A user selects and uploads a PDF or image.
2. The API validates and stores the file.
3. The API creates a catalog import record.
4. The document extraction layer reads embedded PDF text where possible.
5. An OCR or multimodal AI adapter extracts structured product candidates.
6. The API validates and stores candidates as **draft imported products**.
7. The web UI displays the candidates for review.
8. The user can edit, remove, or add candidates.
9. The user explicitly confirms the import.
10. The API creates actual catalog products in a database transaction.

Imported candidates must not become published products automatically.

### Initial import statuses

Use a small, explicit status lifecycle. A possible starting set:

- `pending`
- `processing`
- `needs_review`
- `completed`
- `failed`

Adjust the lifecycle only when implementation requirements justify it. Document transitions and make processing idempotent where practical.

### Initial product fields

Start with a deliberately small product model:

- `id`
- `store_id` (when store ownership is introduced)
- `name`
- `description` (nullable)
- `price` (nullable during extraction; required before publication if the business rules require it)
- `currency`
- `category_id` (nullable)
- timestamps

Do not prematurely implement complex inventory, variants, promotions, or multi-branch support. Variants can be added when real catalog examples require them.

For extracted candidates, retain extraction-specific metadata separately from the final product model. This can include source page, confidence or review hints, and validation issues. Confidence scores are hints only, not guarantees of correctness.

## API design principles

- Use resource-oriented REST endpoints with consistent naming and response shapes.
- Version the API when a real compatibility need arises; avoid speculative versioning complexity in the first local milestone.
- Validate path parameters, query parameters, headers, and request bodies at the API boundary.
- Return appropriate HTTP status codes and predictable error responses.
- Keep authentication and authorization in the API. Never trust a store or user ID supplied by the client without checking permissions.
- Enforce ownership checks on every store-scoped resource.
- Add pagination to collection endpoints when collections can grow.
- Avoid exposing database models directly as public API contracts. Define request and response schemas.
- Keep API documentation current, preferably using OpenAPI once the initial endpoints stabilize.
- Design endpoints so a future mobile client can use them without depending on web-only cookies, server components, or Next.js conventions.

Possible initial catalog-import endpoints:

- `POST /api/catalog-imports` — upload and create an import.
- `GET /api/catalog-imports/:id` — retrieve import status and draft candidates.
- `PATCH /api/catalog-imports/:id/products/:productId` — edit a draft candidate.
- `DELETE /api/catalog-imports/:id/products/:productId` — remove a draft candidate.
- `POST /api/catalog-imports/:id/confirm` — confirm and create products.

These are proposed starting points, not a reason to implement every endpoint before the upload vertical slice works.

## Suggested repository structure

Use a monorepo only while it provides clear value. Keep frontend and backend independently runnable and deployable.

```text
chatel/
├── apps/
│   ├── web/                 # Next.js, React, TypeScript
│   └── api/                 # Hono, TypeScript
├── packages/
│   └── shared/              # Optional shared types/schemas; add when useful
├── docs/
├── .gitignore
├── package.json
└── README.md
```

Possible backend organization:

```text
apps/api/src/
├── app.ts
├── index.ts
├── config/
├── db/
│   ├── schema/
│   └── migrations/
├── middleware/
├── modules/
│   └── catalog-imports/
│       ├── routes.ts
│       ├── service.ts
│       ├── repository.ts
│       ├── schemas.ts
│       └── types.ts
├── services/
│   ├── document-extraction/
│   ├── file-storage/
│   └── ai-extraction/
└── lib/
```

Organize by feature/domain where possible. Avoid creating empty abstractions or layers that do not yet solve a real problem.

## Local development expectations

- Both web and API applications must run locally.
- Provide clear root-level scripts for development, linting, type checking, and tests.
- Include `.env.example` files with variable names and safe placeholder values, never real secrets.
- Keep uploads, local databases, build output, and secrets out of Git.
- Document prerequisites and setup steps in the README.
- Prefer Docker Compose for local PostgreSQL if it makes onboarding reproducible.
- Add a health endpoint to the API, for example `GET /health`.
- Keep local development independent of paid cloud services wherever practical.

## Security and reliability

- Never commit API keys, passwords, tokens, or production credentials.
- Validate and limit uploaded files; consider PDF page count and decompressed/rendered size when processing documents.
- Protect against path traversal and unsafe filenames.
- Do not allow a user to read, modify, or confirm another business's imports.
- Do not trust AI-generated values or client-side validation.
- Avoid logging document contents, secrets, or sensitive customer information.
- Use database transactions for import confirmation.
- Handle retries and duplicate submissions safely.
- Plan backups before using real business data in production.

## Engineering workflow and guidance for coding agents

When working on this repository:

1. Read this file and the relevant README or feature documentation before making changes.
2. Inspect the existing implementation before proposing or creating new files.
3. Work in small, verifiable steps. Do not implement the entire roadmap in one pass.
4. State the intended change and acceptance criteria before substantial implementation.
5. Prefer straightforward, maintainable TypeScript over unnecessary abstractions.
6. Preserve strict typing. Avoid `any`; if unavoidable, isolate it and explain why.
7. Validate all untrusted input at system boundaries.
8. Keep business logic in the Hono API and presentation logic in the web application.
9. Do not add dependencies unless they solve a concrete requirement. Explain meaningful new dependencies.
10. Add or update tests for business rules, validation, and important failure cases.
11. Run relevant tests, linting, and type checking after changes. Report commands run and any failures honestly.
12. Do not silently change architectural decisions, API contracts, database schema, or product scope. Explain the trade-off and ask when the decision materially affects the project.
13. Do not add cloud infrastructure, payment processing, queues, Redis, microservices, or native mobile code unless explicitly requested or justified by a demonstrated requirement.
14. Update documentation when setup, API behavior, data models, or architecture changes.

## Out of scope for the first local milestone

Unless explicitly requested, do not start with:

- Native Android or iOS applications.
- Integrated payments.
- Delivery tracking or a delivery network.
- Microservices.
- Kubernetes.
- Redis or a distributed job queue.
- Advanced analytics.
- Complex inventory management.
- Automatic product image generation.
- Automatic publishing of AI-extracted products.

## Product principles

- Optimize for local businesses that may currently manage catalogs using social media posts, photos, flyers, spreadsheets, or PDFs.
- Make onboarding and catalog maintenance straightforward for non-technical business owners.
- Keep the initial experience mobile-friendly even though the first client is the web application.
- Do not assume every uploaded catalog is clean, structured, or machine-readable.
- Human review is part of the intended workflow, not an exception.
- Build only what is needed to validate the next useful end-to-end workflow.

## Current implementation status

The workspace, web app, API, and basic tooling exist. Do not assume a feature is complete unless it is in the repository.

Done:

- pnpm workspace
- Next.js web app in `apps/web`, with TypeScript, Tailwind CSS, and shadcn/ui
- Hono API in `apps/api`, including `GET /` and `GET /health`, validated environment variables, request logging, Zod request validation, and a shared JSON response format
- Biome for formatting and linting
- Root development scripts
- `.env.example` files
- Local PostgreSQL 19 through Docker Compose (`pnpm db:up`)
- Drizzle ORM, with Better Auth tables migrated from `apps/api/src/db/migrations`
- Better Auth on the Hono API, with email and password sign-in and roles `SUPER_ADMIN`, `ADMIN`, `CUSTOMER`, and `BUSINESS_OWNER`
- Public customer sign-up at `/register`. The role is always `CUSTOMER`, and the client cannot set it. A customer's dashboard is only "Mis pedidos" (`/dashboard/orders`). It shows an empty history until orders exist in the API.
- Password reset by email: Better Auth's reset endpoints, a Resend email, and the web pages `/forgot-password` and `/reset-password`
- Store and category tables, with public paginated lists and create, update, and soft-delete endpoints. Category changes require an admin or super admin. An admin invites a store owner by email. The link carries a signed token for that email that expires after 24 hours. The invitee creates a `BUSINESS_OWNER` account and then saves the store as a draft. Updating or deleting a store requires an admin, a super admin, or that owner.
- Product and import tables (migration `0004_products_and_imports`), with no endpoints yet:
  - `product`: one store's catalog item. Price and currency are optional on a draft, but a price needs a currency (`NIO` or `USD`) and an active product needs a price. The SKU is unique per store, ignoring case and deleted products. `stock` is an optional whole number, never negative (migration `0007_product_stock`).
  - `import_jobs`: one uploaded file (`kind` is `image` or `sheet`), linked to its user and its store. Status lifecycle: `queued` → `processing` → `review` → `completed`, or `processing` → `failed`, and a failed job can be queued again. These statuses replace the suggested `pending`/`needs_review` set above.
  - `import_items`: extracted candidates. `data` holds the extracted values, `valid` and `errors` record whether they pass `ProductImportSchema`, `action` is `create`, `update` or `skip`, and `matched_product_id` names the product an update would change.
  - Product validation lives in `apps/api/src/modules/products/schemas.ts`. `ProductImportSchema` requires a nonnegative price with at most two decimals and an explicit currency, with no default. `checkImportItem` in `modules/imports/validation.ts` gives the `valid` and `errors` values for an item.

- Import upload and read endpoints under `/api/imports` (see the README):
  - Spreadsheets go to private storage behind `PrivateFileStorage` (`services/file-storage/private.ts`): local disk in development, a private R2 bucket in production.
  - Images are uploaded by the browser straight to the private R2 bucket with a signed URL (`POST /api/imports/image-uploads`), then checked by `POST /api/imports/:id/upload-complete`. R2 is required for images even locally.
  - Uploading does not process: a job waits as `uploaded` until `POST /api/imports/:id/process` (statuses `uploading` and `uploaded`, migration `0009`). The same endpoint requeues a failed job.
  - Jobs go to `ImportQueue` (`modules/imports/queue.ts`). The Node server runs the handler in the same process; the Cloudflare Worker entry (`src/worker.ts`, `wrangler.jsonc`, requested by the owner) sends jobs to Cloudflare Queues and consumes them with the same handler, with a dead letter queue and a 10-minute cron for stale jobs. The `queued` row is the durable record; `claimed_at` (migration `0023`) lets a delivery take over a job whose consumer died.
  - In the Worker, `db` (`db/client.ts`) is a per-invocation connection through `withDatabase`, and private files use the `IMPORTS_BUCKET` R2 binding.
  - The limit of 20 imports per user per 24 hours is counted in Postgres under a per-user advisory lock.

- Image extraction client in `apps/api/src/lib/ai/` (not yet called by the queue). `extractProductsFromImage` sends one image to `claude-sonnet-5-5` with a structured-output schema `{ products: [...] }` built from `ProductImport`'s fields and returns the products unvalidated. It throws `AiExtractionError`, whose `retryable` is true for 429, 5xx, overload, and connection failures. The API key is `ANTHROPIC_API_KEY`.
- Spreadsheet reading in `apps/api/src/lib/import/`, also not yet called by the queue:
  - `extractProductsFromSheet` reads the first sheet of an xlsx, xls or csv file with SheetJS. It skips empty rows and rejects files with more than 5,000 data rows.
  - It sends only the headers and the first 5 rows to `claude-haiku-5-5`, with a forced `column_mapping` tool call, to learn which column holds which field.
  - It then reads every row in code, normalizing prices, currencies and stock. It returns the mapping, plus the rows with any problems found in each.
  - SheetJS is installed from `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`, not npm: the npm `xlsx` package is outdated and has known vulnerabilities. Upgrade it by changing that URL.

- Import processing (`modules/imports/process.ts`, registered in `src/index.ts`, see the README):
  - Extracts, validates and matches every item, and saves the items in one transaction, so a job ends in `review` or `failed`.
  - Default currency (a product decision that overrides "never invent currencies" for this one field): when the file states no currency, `buildItems` fills in `NIO`. A stated `NIO` or `USD` is kept, and a currency the file names that we don't accept (for example EUR) keeps its error. `ProductImportSchema` itself still has no default; the owner reviews every item before confirming.
  - Retries recoverable failures up to 3 attempts with backoff, and queues unfinished jobs again at startup.
  - Migration `0005_import_item_position` added `position` and `source_row` to `import_items`.

- Review endpoints (`modules/imports/review.ts`): edit an item, and confirm a job into products. Both lock the job row. Confirm runs in one transaction, makes every product it creates or updates `ACTIVE` (the confirm is the owner's review; a valid item always has a price), and saves its counts in `import_jobs.confirm_result` (migration `0006`) so a repeated confirm returns them.

- Seller import screens in `apps/web`:
  - `/dashboard/products/import`: upload a spreadsheet or several images (one job per image), and see recent imports, each with a "Procesar" button while it is uploaded. Under the drop zone, a "Procesar" button stays disabled until the selected files finish uploading, then processes them all; with a single file it then opens that import's page.
  - `/dashboard/products/import/[jobId]`: waits for the job, polling every 3 seconds while it is queued or processing, then shows the review table or the confirmation summary.
  - In the review table, edits save when a cell loses focus. Rows with errors are shown in red with their messages. It shows the spreadsheet column mapping (stored in `import_jobs.column_mapping`, migration `0008`) and a badge for the product an item matches.

- Dashboard product list: `GET /api/stores/:id/products` (`modules/products/service.ts`, owner or admin only, every status, `status` filter, `q` search by name or SKU, paginated) and `/dashboard/products` (`components/product-list.tsx`).

- Product editing: `POST /api/stores/:id/products`, and `GET`/`PATCH`/`DELETE /api/products/:id` (`modules/products/`, see the README). Products have up to 8 images in `product_image` (migration `0010`), main image first, copied to `product.image_url`. Image URLs must come from the product image upload (`POST /api/uploads`, `kind=product`).
  - In the web app, `components/product-form.tsx` is one form for `/dashboard/products/new` and `/dashboard/products/[productId]/edit`. It adds images with `ImageDropzone`, which now has a `multiple` mode, and lets the owner pick the main image, reorder and remove images.
  - Each row of the product list has a menu: edit, activate, move to draft, archive, delete (with a confirmation).
  - Rows have checkboxes (the header one selects the page) for bulk actions: make visible, move to draft, assign a category or remove it, delete (with a confirmation). They reuse the one-product `PATCH`/`DELETE` endpoints, four at a time, and report the ones that failed (for example, active without a price).

- Product categories (migration `0011_product_categories`, `modules/product-categories/`): each store has its own `product_category` list, separate from the admin `category` list that classifies stores. `product.category_id` is optional. Names are unique per store ignoring case and accents, up to 200 per store; deleting one leaves its products uncategorized.
  - Imports extract a `category` name: the image prompt reads catalog section headings and gets the store's existing category names so it reuses them; spreadsheets map a category column. Names matching an existing category take the store's spelling.
  - Perceived categories (a product decision by the owner, Dec 2026): a product with no heading or category column gets the category the model judges it to be (short, broad Spanish names, reusing the store's). When the model is unsure, the product stays without a category for the owner to assign. Images do this in the extraction prompt; sheet rows without one go to `categorizeProducts` (`lib/ai/categorize-products.ts`, `claude-haiku-5-5`, 200 rows per request). A categorization failure never fails the import, and new names are capped to keep the store within 200 categories.
  - Confirming creates missing categories in the same transaction and, for an update that names a category, overwrites the product's category (a product decision; an item naming none keeps it). The review table marks new categories and shows category changes on updates.
  - In the web app: a category picker in the product form (it can create one), a category filter and label in the product list, and `/dashboard/products/categories` to create, rename and delete them.

- Public store page and search: `/stores/<slug>` has Productos and Información tabs (the dashboard store page shows only the information, to edit). Productos has a search box, a category sidebar (a select on phones) and a sort, all kept in the URL (`q`, `category`, `sort_order`).
  - Products are searched with Postgres full-text search (`services/search/products.ts`, migration `0021`), which replaced Meilisearch to avoid paying for a search server. Triggers on product, category and store changes keep the `product_search` table in step in the same transaction; there is no outbox or sync worker.
  - `product_search` holds only public products: active, undeleted, of a store that is not deleted. Spanish stems, prefixes, accents and typos are handled in SQL (`unaccent`, `fuzzystrmatch`, the `search_word` list). The API answers searches with category counts. `pnpm search:reindex` rebuilds the rows.

- Product page `/products/<id>` (server-rendered, with title, description and Open Graph image): image gallery, name, price, category, description and the store. Catalog cards link to it. Ordering has no checkout yet: the order button opens WhatsApp with a prefilled message (8-digit numbers get the 505 prefix), else calls the store, else emails it. Data comes from the public `GET /api/catalog/products/:id`.

- Cart page `/cart` (`components/cart-view.tsx`): the browser cart (`lib/cart.ts`, saved in local storage) grouped by store, with quantity, remove, store subtotals and a summary column with totals per currency. Signed in, the column shows "Crear pedido", which only shows a notice: sending orders is not built yet. Signed out, it shows a message and a login button to `/login?callbackURL=/cart`; the login and sign-up forms return to any same-site `callbackURL` (`safeCallbackPath` in `lib/roles.ts`).

- Admin dashboard views: `/dashboard/users` (super admin only: search, role filter, change role, block), and for admins `/dashboard/orders` and `/dashboard/products` across all stores with a store filter (see the README). Owners keep the order board.
  - Dashboard views share `apps/web/components/dashboard/`: `PageHeader`, `DataTable` and `Pagination`, the filter controls, `StoreFilter` and `usePagedList`. Build new dashboard lists from these.

- Store publishing and suspension (migration `0022_store_status_reason`, see the README): only `ACTIVE` stores are public, and an owner publishes their own draft from the dashboard, and only admins suspend or reactivate, from `/dashboard/stores`. New public queries over stores or their products must filter by `status = 'ACTIVE'`; search does it in `refresh_product_search`.

- New order notices (see the README): the store owner gets a Resend email, and the buyer gets an "Enviar pedido por WhatsApp" `wa.me` link with the order prefilled (after placing it and on a pending order's page). The Cloud API notice below stays in the code but is dormant until its secrets are set.
- WhatsApp order notifications (see the README): when configured, placing an order sends the store an approved WhatsApp template through the Cloud API in the same request, after the order commits, via `ctx.waitUntil` on Workers, with a timeout. A WhatsApp failure never fails or delays the order. The recipients (owner email, store WhatsApp) are read in the order's transaction, so the notification needs no database after the response.

- Stock and final price (migration `0024`, see the README): orders take stock under row locks and give it back when rejected or cancelled; public product responses carry `soldOut`; a pending order's store sets a delivery fee and an adjustment (`PATCH /api/orders/:id/pricing`) and the board confirms the total before accepting.

- Product variants (migration `0025`, see the README): `product_variant` with its own optional price and stock; the owner edits them in the product form, buyers pick one on the product page, the cart keeps one line per variant, and orders take the variant's price and stock. Imports group presentations of one product as variants (migration `0035`, see the README, "Import variants").

- Subscription plans (migration `0026`, `modules/plans/`): plans are rows in `plan` (prices, a launch `discount_price`, limits; null = unlimited). Change a number with an UPDATE, add a plan with an INSERT. An owner's plan and agreed price are in `owner_subscription`; owners without one get the `is_default` plan. Limits are per store and only block adding (products, photos and variants per product, product photo storage measured in `store_upload`, imports per calendar month in Nicaragua time); nothing existing is hidden or deleted. The API answers `409 PLAN_LIMIT_REACHED` with a Spanish message. `GET /api/stores/:id/plan-usage` feeds the owner's usage card. Admins invite owners with a plan and a bank transfer receipt id (`owner_invitation`, listed at `/dashboard/invitations`); accepting creates the subscription.

- Files (migrations `0027_files` and `0028_drop_store_upload`, `modules/files/`, see the README): every upload makes a `file` row with its URL, kind, content type and size. `product_image.file_id`, `store.logo_file_id`/`cover_file_id` and `user.image_file_id` point to it, and the URL columns stay as copies. Saved image URLs must be files of the right kind for that store or user (`uploadedImagesAllowed` in `modules/files/service.ts`). Plan storage counts every image a store shows, logo and cover included, plus uploads from the last day. `GET /api/stores/:id/files` and `/dashboard/store/media` list a store's images with their size and where each is used. `pnpm files:backfill` creates the rows of images saved before `0027`. Deleting unused files is not built.
- Site content (migration `0030_site_content`, `modules/site-content/`): admins and super admins edit, at `/dashboard/banners` ("Contenido del sitio"), the notice bar above every public page (`site_notice`, one row `main`: text, optional link, on/off, optional dates) and the home carousel (`site_banner`: optional image for computer and phone, uploaded with `kind=banner`, texts, link, order, on/off, optional dates). `GET /api/site-content` returns only what shows now (cached 60 s); admin endpoints are under the same path. The carousel hides its arrows with one banner and is left out with none. The migration seeds the notice and slides that were hardcoded before.
- Subscription expiry (migration `0031_subscription_expiry`, `modules/subscriptions/`, see the README): `owner_subscription.paid_until`, payments in `subscription_payment` registered by admins at `/dashboard/subscriptions`, reminder emails 7 and 1 days before, and a daily Worker cron that suspends the active stores of expired owners (`store.suspended_for_payment`; a payment reactivates them). Admin suspensions email the owner.

- Store directory (migration `0032_store_city`, see the README): `store.city` (optional free text; the web forms offer a list of Nicaraguan cities plus "Otra ciudad"), the public `GET /api/stores/directory` with `city`, `categoryId` and `q` filters and city counts, "Cerca de mí" (`lat`/`lng` sort by distance to the store's map point), and the server-rendered page `/stores` (filters in the URL, a plain GET form that also works before JavaScript loads, link pagination).

- Store stats and category order (migration `0033_store_stats`, `modules/stats/`, see the README): daily per-store counts of store views, product views and visitors (no cookies, a daily keyed hash dedupes visitors), plus orders, at `/dashboard/stats` for owners and admins. Owners and admins reorder product categories at `/dashboard/products/categories`.

- Live notifications (migration `0034_notifications`, `modules/notifications/`, see the README): triggers on `import_jobs` and `store` status changes write `notification` rows; `GET /api/notifications/stream` (SSE, session cookie, resumes with Last-Event-ID) feeds toasts, a dashboard bell and the import pages, with polling as the fallback.

- Owner walkthrough (migration `0036_owner_tour`, see the README): a driver.js tour (`components/owner-tour.tsx`, steps in `lib/owner-tour.ts`) opens by itself the first time a store owner reaches `/dashboard`, walks through the store, products, import, categories, orders, stats and plan pages (elements marked with `data-tour`), and `POST /api/me/owner-tour` saves `user.owner_tour_seen_at` when it is finished or closed. "Ver guía otra vez" (summary page and sidebar) replays it.

- Buyer notifications and walkthrough (migration `0039_buyer_notifications`, see the README): a trigger on `orders` notifies the customer of status changes made by the store and of a pending order's new total; the notifications provider lives in the root layout and the site header has a bell. A buyer tour (`lib/customer-tour.ts`, shared `components/guided-tour.tsx`) opens once on `/` for customers, saved in `user.customer_tour_seen_at`.
- WhatsApp sales assistant (migration `0041_whatsapp_assistant`, `modules/whatsapp/`, see the README, "WhatsApp assistant"): Meta's webhook stores chats per store number; a Claude assistant with tools (search products, create order, hand off) answers them; orders can come from WhatsApp without an account (`orders.source`, nullable `customer_id`); owners use `/dashboard/whatsapp`.
- Feature flags (migration `0042_feature_flags`, `modules/feature-flags/`, see the README, "Feature flags"): admins and super admins turn modules on for every store or per store at `/dashboard/features`. The `whatsapp` flag gates the WhatsApp inbox and assistant.

Next: not decided.
