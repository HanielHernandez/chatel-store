# Chatel

Chatel is a web-first marketplace for local businesses in Nicaragua. The first feature is a catalog importer: a business uploads a product catalog as an image or PDF, reviews the extracted products, and saves the approved ones.

The web app is Next.js. The API is a standalone Hono server. Product decisions and agent guidance are in [AGENTS.md](AGENTS.md).

## Prerequisites

- Node.js 22 or newer
- pnpm 11
- Docker, for the local PostgreSQL database

## Setup

```bash
pnpm install
pnpm db:up
pnpm db:migrate
pnpm db:seed
pnpm dev
```

`pnpm db:up` starts PostgreSQL 19 and waits until it is healthy. `pnpm db:down` stops it. Data stays in the `postgres_data` Docker volume. The database is published on port 5433 so it does not collide with another Postgres already using 5432.

`pnpm db:migrate` applies the Drizzle migrations, including the Better Auth tables. `pnpm db:seed` creates the local super admin when that email does not already exist, and adds the base store categories (Moda, Belleza, Hogar, Papelería, Alimentos, Tecnología, Servicios) that are missing.

| App        | URL                          |
| ---------- | ---------------------------- |
| Web        | http://localhost:3000        |
| API        | http://localhost:3001        |
| API health | http://localhost:3001/health |

Run one app with `pnpm dev:web` or `pnpm dev:api`.

## Scripts

| Script                | Purpose                                       |
| --------------------- | --------------------------------------------- |
| `pnpm dev`            | Start the web app and the API                 |
| `pnpm dev:web`        | Start only the web app                        |
| `pnpm dev:api`        | Start only the API                            |
| `pnpm dev:worker`     | Run the API as a Cloudflare Worker locally    |
| `pnpm db:up`          | Start local PostgreSQL                        |
| `pnpm db:down`        | Stop local PostgreSQL                         |
| `pnpm db:migrate`     | Apply database migrations                     |
| `pnpm --filter api db:migrate:deploy` | Apply pending migrations to production (`MIGRATION_DATABASE_URL`); `-- --check` only lists them |
| `pnpm db:seed`        | Seed super admin and store categories         |
| `pnpm search:reindex` | Rebuild the product search rows from products |
| `pnpm files:backfill` | Create the `file` rows of images saved before migration `0027`, once per environment |
| `pnpm build`          | Build both apps                               |
| `pnpm start`          | Run the production builds                     |
| `pnpm lint`           | Check formatting and lint with Biome          |
| `pnpm format`         | Format the repo with Biome                    |
| `pnpm typecheck`      | Typecheck both apps                           |
| `pnpm test`           | Test the API                                  |

## Environment

Copy an example file only when you need to override a default. Do not commit real secrets.

- `apps/web/.env.example` — copy to `apps/web/.env.local`. Next.js loads that file automatically. `NEXT_PUBLIC_API_URL` defaults to `http://localhost:3001`. `NEXT_PUBLIC_MAP_TILE_URL` defaults to OpenStreetMap tiles for the store location map.
- `apps/api/.env.example` — copy to `apps/api/.env` or `apps/api/.env.local`. Values in `.env.local` override `.env`. `PORT` defaults to `3001`. `DATABASE_URL` defaults to the local Docker database, `postgresql://chatel:chatel@localhost:5433/chatel`. `BETTER_AUTH_SECRET` has a local default that must be replaced in production. The seeded super admin is `admin@chatel.local` with password `chatel-local-admin`. `RESEND_API_KEY` and `RESEND_FROM_EMAIL` are required when a new store email does not already belong to an account; the API emails that account a random password. Store logo and banner uploads use `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`, `R2_BUCKET`, and `R2_PUBLIC_URL`. Imported spreadsheets use `FILE_STORAGE`: `local` (the default) writes under `UPLOADS_DIR` (default `apps/api/uploads/`, ignored by Git), and `r2` uses `R2_PRIVATE_BUCKET`, a bucket that must not be public, with the R2 credentials above. Imported images always go to R2, also in local development, because the browser uploads them there directly: to `R2_PRIVATE_BUCKET` when it is set, otherwise to `R2_BUCKET` under `imports/`. Without either, image imports answer `503 STORAGE_NOT_CONFIGURED`. The bucket needs a CORS rule allowing `PUT` with the `content-type` header from the web origin (for example `http://localhost:3000` and the production site). `ANTHROPIC_API_KEY` is the Claude API key used to read products from catalog images; set it in `apps/api/.env.local` locally and in the host's secret settings in production, never in a committed file. Without it, image extraction fails with `NOT_CONFIGURED`. Product search runs in Postgres and needs no settings of its own.

Authentication lives on the API at `/api/auth/*`. Anyone can create an account at `/register` (`POST /api/auth/sign-up/email` with `{ name, email, password }`). A public sign-up always gets the `CUSTOMER` role. If the body includes `role`, the API rejects the request with `400 FIELD_NOT_ALLOWED`. A customer's dashboard shows only `/dashboard/orders` ("Mis pedidos"). A super admin is created by the database seed. A super admin can create admins, customers, and business owners. An admin can create customers and business owners. Nobody can create another super admin through the API.

Password reset uses Better Auth's built-in endpoints. The web page `/forgot-password` sends `POST /api/auth/request-password-reset` with `{ email, redirectTo }`. `redirectTo` must be on a trusted origin (`WEB_ORIGIN`). The response is the same whether or not the account exists. The API emails the link through Resend (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`). If email is not configured or sending fails, the API logs the error and sends nothing. The link opens `GET /api/auth/reset-password/:token` on the API, which checks the token and redirects to `/reset-password?token=…` on the web, or to `?error=INVALID_TOKEN`. That page sends `POST /api/auth/reset-password` with `{ token, newPassword }`. A token lasts 1 hour and works once. A reset signs the user out of all sessions.

`GET /api/categories` and `GET /api/stores` are public. Both accept `page`, `pageSize` (maximum 100), `sort` (`order`, `name`, `createdAt`, or `updatedAt`), and `order` (`asc` or `desc`). Stores also accept `categoryId`. A list response is `{ "data": { "items", "page", "pageSize", "total" } }`. `sort=order` sorts by each record's `sortOrder`.

`GET /api/stores/directory` is the public store directory (web page `/stores`, linked from the header and the home page). It lists only `ACTIVE`, undeleted stores, best reviewed first, then by name. It accepts `page`, `pageSize` (default 24, maximum 60), `city` (matched ignoring case), `categoryId`, and `q` (part of the store name, ignoring accents). With `lat` and `lng` (both or neither) it lists only stores with a map point, nearest first, and each item gets `distanceKm` (straight-line, rounded to 0.1 km; `null` otherwise); `radiusKm` (up to 500) leaves out farther ones. The web's "Cerca de mí" button asks the browser for the location and puts it in the URL rounded to 3 decimals (about 100 m); `/stores?near=1` (linked from the home page) asks on arrival. Each item has only `id`, `name`, `slug`, `description`, `logoUrl`, `city`, `avgRating`, `reviewCount` and `category`. The response adds `cities`: every city that has an active store, with `storeCount`, for the filter. Stores have an optional `city` (migration `0032_store_city`, up to 80 characters) that owners and admins pick in the store forms from a list of Nicaraguan cities (`apps/web/lib/cities.ts`) or type in; stores without one appear only under "Todas las ciudades".

A store's `openingHours` is a list of day groups that share the same hours, or `null` if the store hasn't given them: `[{ "days": ["monday", "tuesday", "wednesday", "thursday", "friday"], "open": "08:00", "close": "17:00" }]`. Times are `HH:MM` in the store's local time. A day in no group is closed. A `close` earlier than `open` means the store closes the next day. The API rejects:

- a group with no days or a repeated day
- a day that appears in more than one group
- equal opening and closing times
- an overnight group that closes after the next day opens

The API returns days in order, Monday to Sunday. Migration `0003_opening_hours_groups` converted the old per-day format.

Product imports need a signed-in user:

Uploading and processing are separate steps: nothing is read until the user asks with `POST /api/imports/:id/process`. Job statuses: `uploading` → `uploaded` → `queued` → `processing` → `review` → `completed`, or `failed` (migration `0009`).

- `POST /api/imports` uploads a spreadsheet: multipart form data with `file` and `storeId`.
  - The user must be able to manage that store: its owner or an admin.
  - Allowed files are XLSX, XLS or CSV, up to 10 MB. The API detects the type from the file's bytes, and the file name's extension must match it. An image answers `400 IMAGE_UPLOAD_REQUIRED`.
  - The file is stored privately under `imports/{userId}/{jobId}/{cleaned-name}.{ext}` and the job is created as `uploaded`. The response is `202 { "data": { "jobId" } }`.
- Images go straight from the browser to the private R2 bucket:
  1. `POST /api/imports/image-uploads` with `{ storeId, filename, contentType, size }` checks the store, the declared type (JPG, PNG, WebP or GIF, matching the extension) and the size (7 MB), creates the job as `uploading`, and returns `201 { jobId, uploadUrl, method: "PUT", headers, expiresAt }`. The URL is signed for that key and content type and expires in 10 minutes.
  2. The browser `PUT`s the file to `uploadUrl` with `headers`.
  3. `POST /api/imports/:id/upload-complete` reads what arrived: a missing file answers `409 UPLOAD_MISSING`; a file over 7 MB, or whose bytes are not an image, is deleted with its job (`413` or `400`). Otherwise the job becomes `uploaded`. Repeating the call returns the job.
- `POST /api/imports/:id/process` queues an `uploaded` or `failed` job and returns it as `queued` (`202`). Repeating it while queued or processing changes nothing; other statuses answer `409 IMPORT_NOT_PROCESSABLE`.
- Processing assigns categories by perception: a product without a section heading (images) or a category cell (spreadsheets) gets the category the model judges it to be, reusing the store's names; a doubtful one gets none. Spreadsheet rows are sorted by `claude-haiku-5-5` after extraction, and a failure there only leaves them uncategorized. Confirming creates the new categories, which the owner can rename or delete later.
- Each user can create 20 imports in any 24 hours, counted when the job is created. Past that, the API answers `429 RATE_LIMITED` with a `Retry-After` header.
- `GET /api/imports/:id` returns the job and its items. Only the user who created the job can read it; anyone else gets `404`.
  - For a spreadsheet, the job has `columnMapping`: the headers, and the header each field was read from. Once confirmed, it has `confirmResult`.
  - Each item has `matchedProduct` (`id`, `name`, `sku`, and `category`, the name of its current category) while the product it matches still exists.
  - Each item has `categoryStatus`: `existing` when the store has a category with the item's name (ignoring case, accents and spacing), `new` when confirming will create it, and `null` when the item names none. An `update` item that would replace its product's category with another has `categoryChange` (`from`, `to`).
- `GET /api/imports` lists the user's own jobs, newest first, and accepts `page` and `pageSize`.
- `PATCH /api/imports/:id/items/:itemId` edits an item of a job in `review`. It returns the item, checked again (`valid`, `errors`).
  - The body can have `data` (any of `name`, `description`, `price`, `currency`, `sku`, `stock`, `category`; the keys sent replace the stored ones; a blank `category` becomes `null`), `action` (`create`, `update` or `skip`), and `matchedProductId`.
  - A SKU repeated in the import is flagged on every item after the first. The flags are recomputed across the whole import after each edit.
  - Any other field is a `400`.
  - An `update` must name a product of the job's store, otherwise it answers `400 MATCH_REQUIRED`.
- `GET /api/stores/:id/products` lists a store's products for its owner (or an admin): every status (`DRAFT`, `ACTIVE`, `ARCHIVED`), without deleted ones, most recently changed first. It accepts `page`, `pageSize` (maximum 100), `status` to pick one status, `categoryId` to pick one category, and `q` to search the name or SKU. Another user gets `403`, and an unknown store `404`.
- `POST /api/stores/:id/products` creates a product: `name`, and optionally `description`, `price`, `currency` (`NIO` or `USD`), `sku`, `stock`, `categoryId`, `status` (default `DRAFT`) and `images`. Unknown fields answer `400`. A product response includes `categoryId` and `categoryName`.
- `GET`, `PATCH` and `DELETE /api/products/:id` read, edit and delete one product, for its store's owner or an admin; anyone else gets `404`. `PATCH` takes any of the create fields, and the ones sent replace the saved ones. `DELETE` is a soft delete: the product leaves every list and its SKU is free again.
  - A draft may have no price. A price needs a currency, and an `ACTIVE` product needs a price. These are checked on the values the product will have, and refused with `400 VALIDATION_ERROR` and Spanish `fieldErrors`.
  - A SKU another live product of the store uses, ignoring case, answers `409 SKU_TAKEN`.
  - `categoryId` must be one of the store's own product categories, or `null` for none; another store's category answers `400 VALIDATION_ERROR` with a `categoryId` field error.
  - `images` is the whole ordered list of image URLs, up to 8, without repeats; the first is the main image. When `R2_PUBLIC_URL` is set, each URL must be a `product` file from `POST /api/uploads` of this store (or uploaded by the actor and not yet in any store), unless the product already shows it. They live in `product_image` (migration `0010`), and `product.image_url` keeps a copy of the main image for lists. A product response includes `images`.
- Product categories belong to one store and group its products, such as "Bebidas" (table `product_category`, migration `0011`; `product.category_id` is optional). They are separate from the admin-managed `category` list that classifies stores.
  - `GET /api/stores/:id/product-categories` lists a store's categories with `productCount`, and `POST` creates one (`name`, optional `sortOrder`), for the store's owner or an admin; anyone else gets `403`. A store has at most 200, and is not paginated.
  - `PATCH` and `DELETE /api/product-categories/:id` rename and delete one. A name another category of the store has, ignoring case and accents, answers `409 CATEGORY_NAME_TAKEN`. Deleting is a soft delete that leaves its products without a category.
- A store's public catalog needs no sign-in. It covers any store that is not deleted, and only its `ACTIVE`, undeleted products; another id answers `404`.
  - `GET /api/stores/:id/catalog/products` searches it with Postgres full-text search (see Search below). It accepts `page`, `pageSize` (default 24, maximum 100), `q` (up to 200 characters, typo-tolerant, matching name, category, SKU, description and store name), `categoryId`, and `sort`: `relevance` (the default with `q`), `name` (the default without), `newest`, `updated`, `price_asc` or `price_desc`. Price sorts compare the number and ignore the currency. Each item has only `id`, `name`, `price`, `currency`, `imageUrl` and `categoryId`. The response adds `facets`: `total`, the matches in every category, and `categories`, the matches per category id, both for the same `q` without the category filter. If the search query fails, it answers `503 SEARCH_UNAVAILABLE`.
  - `GET /api/catalog/products` searches every store's public products. It accepts the same `page`, `pageSize`, `q` and `sort` as a store catalog. `category` is a category name, so two stores that use the same name share one filter. `priceMin` and `priceMax` are inclusive bounds on the stored number and ignore the currency; a product with no price stays in the results only when neither is set. Each item adds `categoryName`, `storeName` and `storeSlug`. `facets.categories` counts matches per category name, ignoring the selected category but keeping the price bounds. `facets.price` is `{ min, max }` for the same search and category, ignoring the slider, or `null` when no match has a price. An unknown `sort`, a bound that is not a price, or a `priceMin` above `priceMax` answers `400`.
  - `GET /api/catalog/products/suggest?q=` returns `{ items }` with at most 10 of those matches, for a search box preview. `q` is required.
  - Reviews: `GET /api/catalog/products/:id/reviews` (public) takes `page`, `pageSize` (default 10, maximum 50) and `sort`: `recent` (the default), `highest` or `lowest`, and returns the page with `total`, `avgRating` and a star `distribution`. `GET` and `PUT /api/catalog/products/:id/reviews/me` need a session: `GET` says whether the user can review (`canReview`, `reason` `ORDER_REQUIRED`) and returns their review; `PUT` saves `{ rating: 1-5, comment? }`, creating the review (`201`) or replacing the user's earlier one (`200`). Only a customer with a `completed` order that includes the product can review it; anyone else gets `403 ORDER_REQUIRED`. In the same transaction the product's `avg_rating` and `review_count` are recalculated, and so are its store's, as the average of all reviews of the store's products. Public product and store responses include `avgRating` (null until a first review) and `reviewCount`.
  - `GET /api/catalog/products/:id` is one product's public page: `id`, `name`, `description`, `price`, `currency`, `images` (main image first), `category` (`id`, `name`) or `null`, and `store` with the contact details a visitor orders through (`id`, `name`, `slug`, `logoUrl`, `whatsapp`, `phone`, `email`). A draft, archived or deleted product, or one of a deleted store, answers `404`, the same as a missing one.
  - `GET /api/stores/:id/catalog/categories` lists, from Postgres, the store's categories that have active products, with `productCount`, in their display order.
- `POST /api/imports/:id/confirm` takes `{ "itemIds"?: string[] }`. Without `itemIds`, it confirms every item not marked `skip`.
  - In one transaction:
    - Items that pass `ProductImportSchema` become products of the job's store: `create` items as new products, `update` items as changes to their matched product. Every product written becomes `ACTIVE`: confirming is the owner's review, and a valid item always has a price.
    - Only name, description, price, currency, SKU, stock and category are written, plus the `ACTIVE` status. An update keeps the product's description, SKU, stock and category when the item has none; an item that names a category replaces the product's.
    - Categories the store doesn't have are created, one per name ignoring case and accents, with the first spelling in the import. Past 200 categories per store, it answers `409 CATEGORY_LIMIT` and writes nothing.
    - The job becomes `completed`.
  - It returns `{ created, updated, skipped, invalid, categoriesCreated }`.
  - A SKU another product already uses, or an update whose product was deleted, answers `409 IMPORT_CONFLICTS` with the items, and nothing is written.
  - Confirming again returns the first result and writes nothing.

Imports are processed by `createImportJobHandler` (`src/modules/imports/process.ts`). The same handler runs in two places (see [Import queue](#import-queue)): in the Node API process, on the in-process queue registered in `src/index.ts`, or in the Cloudflare Worker, as the consumer of the `chatel-imports` queue (`src/worker.ts`). Either way:

1. The job moves from `queued` to `processing`.
2. Its file is read from private storage. An image goes to Claude with the names of the store's product categories; a spreadsheet is read in code, with Claude only mapping its columns (including a category column).
   - For an image, `category` is the catalog section heading a product is listed under. The model may also use one of the store's existing categories for a product that clearly belongs to it; it never invents a new category without a heading.
   - A category name that matches one of the store's, ignoring case, accents and spacing, is written the way the store spells it.
3. Every product found becomes an `import_items` row, in file order (`position`, plus `source_row` for spreadsheets).
   - Rows that fail `ProductImportSchema` are kept with `valid = false` and their `errors`, so the owner can fix them.
   - An item whose SKU matches one of the store's products (ignoring case) gets `action = 'update'` and `matched_product_id`. An item without a SKU matches by name, ignoring case, accents and spacing, but only when exactly one product has that name.
   - A SKU repeated in the file makes the later item invalid.
4. The items are saved in chunks of 100 in one transaction, and the job moves to `review` with `total_items`.

A failure the API may recover from (rate limit, overload, server error, storage or database trouble) puts the job back to `queued`. It is retried after about 30 seconds, then 60, for up to 3 attempts. Any other failure, or the third attempt, sets the job to `failed` with a message for the owner in `error`. Claiming a job records `claimed_at` (migration `0023`). A job still `processing` 16 minutes after its claim was cut off (a Worker consumer runs for at most 15), so a later delivery may take it over. In Node, jobs left `queued` or `processing` are queued again when the API starts; on Cloudflare a cron does it every 10 minutes. Processing a job again replaces its items, so it never duplicates them.

### Import queue

|                | Node (`pnpm dev`, `pnpm start`)  | Cloudflare Worker (`pnpm dev:worker`, deployed)                                                                           |
| -------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Entry          | `src/index.ts`                   | `src/worker.ts`, configured in `apps/api/wrangler.jsonc`                                                                  |
| Queue          | In memory, same process          | Cloudflare Queues: `chatel-imports`, dead letters in `chatel-imports-dlq`                                                 |
| Retries        | `setTimeout` in the process      | `message.retry({ delaySeconds })`; after `max_retries` the message goes to the DLQ, whose consumer marks the job `failed` |
| Forgotten jobs | Requeued at startup              | Cron every 10 minutes (`requeueStaleImports`): jobs `queued` for 10 minutes, or `processing` past the 16-minute claim     |
| Spreadsheets   | `FILE_STORAGE` (`local` or `r2`) | The `IMPORTS_BUCKET` R2 binding (simulated on disk by `wrangler dev`)                                                     |
| Database       | `DATABASE_URL`, one shared pool  | `HYPERDRIVE` binding if present, else `DATABASE_URL`; one connection per invocation                                       |
| Settings       | `.env`, `.env.local`             | The same `.env`, `.env.local` locally (wrangler reads them), `wrangler secret put` in production                          |

`pnpm dev:worker` runs `wrangler dev`: the API answers on http://localhost:3001, the same port as the Node API (run one at a time), and the queues, the R2 bucket and the cron are simulated locally, with no Cloudflare account. It still uses the local Postgres from `DATABASE_URL`, and image imports still need real R2 credentials. Don't create a `.dev.vars` file: when it exists, wrangler ignores `.env`. Add `--test-scheduled` to trigger the cron with `curl "http://localhost:3001/cdn-cgi/handler/scheduled?cron=*/10+*+*+*+*"`.

To deploy: create the queues (`wrangler queues create chatel-imports` and `chatel-imports-dlq`), the private bucket (`chatel-private`, the same one as `R2_PRIVATE_BUCKET`), and a Hyperdrive config for the production database, add its binding to `wrangler.jsonc`, set each secret with `wrangler secret put`, then `wrangler deploy`. The consumer reads spreadsheets with SheetJS, which needs the Workers Paid plan's CPU time (`limits.cpu_ms`).

`POST /api/uploads` accepts a logo, banner or product image (`kind`: `logo`, `cover` or `product`) for an admin, super admin, or business owner, and a profile picture (`avatar`) for any signed-in user. The file must be a JPEG, PNG, or WebP of at most 5 MB. The API stores it with the S3 client in the configured R2 bucket and returns `{ id, url }`.

### Files

Every upload makes a row in `file` (migrations `0027` and `0028`, which replaced `store_upload`): its object key, public URL, kind, content type, size in bytes, store and uploader. A `storeId` in the upload names the store, which the actor must manage; a product photo without one goes to the owner's first store. A logo or cover uploaded before its store exists has no store until the store is saved with it. Avatars never have a store.

The rows that show an image point to its file and keep a copy of its URL, so public responses, orders and search are unchanged: `product_image.file_id`, `store.logo_file_id` and `store.cover_file_id`, and `user.image_file_id`. Saving a product, store or profile looks the file up by URL. When `R2_PUBLIC_URL` is set, the URL must be a file of the right kind, either of that store or not yet in any store and uploaded by the actor (an admin may use anyone's), and saving gives the file the store. A URL the record already has is always accepted. A profile picture must be an `avatar` uploaded by that user.

A store's plan storage counts the bytes of its files that are shown (on an undeleted product, or as its logo or cover) plus those uploaded in the last day, which may belong to a form still open. Removing a photo from a product, or deleting the product, frees its space.

`GET /api/stores/:id/files` lists a store's files for its owner or an admin, newest first, paginated, with `kind` (`product`, `logo` or `cover`) and `used` (`true` or `false`) filters. Each item has `bytes` and `usedBy`, the products that show it, or `logo` or `cover`. The response adds `storageBytes` (what counts toward the plan) and `limitBytes` (null when unlimited). The web page is `/dashboard/store/media` ("Imágenes").

Images saved before files were kept have no `file` row. `pnpm files:backfill` creates them: it reads each one's size from R2 with `HeadObject` (null when it can't), then points the rows that show them at them. It needs the R2 settings, and running it again only adds what is still missing.

An admin invites a store owner with `POST /api/owner-invites`. The email contains a link to `/onboarding?token=...`. The token is signed with the invited email address and expires after 24 hours. The invited person creates a `BUSINESS_OWNER` account, then finishes the store in the same wizard through `POST /api/stores/onboarding`. After the store is saved, the owner is sent to the dashboard, where they see that store, its orders, a blank products page, and their profile. `GET /api/stores/mine` returns only the signed-in user's stores. The location step can save `latitude` and `longitude` from the map. Both may be omitted. An update that does not send coordinates leaves the saved point unchanged. Updating or deleting a store requires an admin, a super admin, or that owner user. Delete sets `deletedAt`, and those records leave the public lists. A category that still has stores cannot be deleted. New stores default to status `DRAFT`. Creating, updating, and deleting a category requires an admin or super admin.

Successful JSON responses use `{ "data": ... }`. Errors use `{ "error": { "code", "message" } }`. Better Auth keeps its own response shape on `/api/auth/*`. The API allows the web origin to call `/api/*` with credentials.

## New order notices

When an order is placed (`POST /api/orders`), the store hears about it in two ways that need no Meta business account:

- **Email to the store owner** (`src/services/email/new-order.ts`, Resend): sent to the owner's account email from `RESEND_FROM_EMAIL`, with the lines, total, contact and delivery details, reply-to the customer. The customer gets a confirmation email too. Both are sent after the order commits, through `ctx.waitUntil` on Workers, and never fail or delay the order. Needs `RESEND_API_KEY` and `RESEND_FROM_EMAIL`.
- **"Enviar pedido por WhatsApp" for the buyer** (web, `lib/whatsapp.ts`): after placing the order, and on a pending order's page, the buyer gets a `wa.me` link to the store's `whatsapp` number with the order already written (buyer's name, order number, products, subtotal, delivery address or "Retiro en local", payment method if chosen, notes, and a link to `/orders/<id>`, which the customer and the store's owner can open after signing in). The buyer sends it from their own WhatsApp. An 8-digit number gets the `505` prefix; a store without a WhatsApp number shows no button. Order responses include `store.whatsapp` for this. In the cart the buyer picks transfer or cash (see "Payment methods and delivery fee"); "Pedir por WhatsApp" creates the order like "Crear pedido" and then opens that `wa.me` link in a new tab (the same tab if the browser blocks it); The cart prefills phone and address from the profile.

## WhatsApp order notifications (Cloud API, dormant)

This is off until its secrets are set: with no `WHATSAPP_ACCESS_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID`, no call is made. When an order is placed (`POST /api/orders`), the same request tells the store on WhatsApp through Meta's WhatsApp Cloud API, with one plain HTTP call (`src/services/whatsapp/new-order.ts`, no SDK, no queue). It goes to the store's `whatsapp` number; an 8-digit number gets the `505` prefix. The order emails go out the same way.

- The order never waits for or fails because of WhatsApp. The message is sent after the order commits, as background work: on Cloudflare Workers through `ctx.waitUntil` (`src/http/background.ts`), so the response goes out first and the Worker stays alive until the call ends; in Node the promise just runs. The call gives up after `WHATSAPP_TIMEOUT_MS` (default 5000). Errors are logged with Meta's error code and swallowed.
- Settings: `WHATSAPP_ACCESS_TOKEN` (a permanent System User token with `whatsapp_business_messaging`) and `WHATSAPP_PHONE_NUMBER_ID` (the sending number's id, not the number itself). Without both, nothing is sent. Optional: `WHATSAPP_API_VERSION` (default `v23.0`), `WHATSAPP_ORDER_TEMPLATE` (default `nuevo_pedido`), `WHATSAPP_TEMPLATE_LANGUAGE` (default `es`). In production set the token with `wrangler secret put WHATSAPP_ACCESS_TOKEN`; never commit it.
- A business can only start a WhatsApp conversation with an approved template, so the message is a template. Create it in WhatsApp Manager as a Utility template named `nuevo_pedido`, language Spanish (`es`), with a body like:

  ```text
  Nuevo pedido en {{1}} (#{{2}}).
  Cliente: {{3}}, {{4}}
  Productos: {{5}}
  Total: {{6}}
  {{7}}
  Ingresá a tu panel de Chatel para aceptar o rechazar el pedido.
  ```

  `{{1}}` store, `{{2}}` order number (first 8 characters of its id), `{{3}}` contact name, `{{4}}` contact phone, `{{5}}` products on one line, `{{6}}` total, `{{7}}` pickup or delivery address, plus notes. Parameters can't contain line breaks, so the code flattens them.

## WhatsApp assistant

Migration `0041_whatsapp_assistant`, `src/modules/whatsapp/`. A sales assistant answers customers who write to a store's WhatsApp number: it searches the store's catalog, creates orders when the customer confirms, and hands the chat to the owner when it can't help. The owner sees every chat at `/dashboard/whatsapp`, can reply, take a chat and give it back, and turns the assistant on or off with their own instructions.

- Tables: `whatsapp_channel` (one number per store, by Meta's Phone number ID; `bot_enabled`, `instructions`), `whatsapp_conversation` (one per customer number; `mode` is `bot` or `human`), `whatsapp_message` (customer, bot, owner, and system notes; Meta's message id is unique, so a retried webhook is stored once).
- Webhook: `GET /webhooks/whatsapp` answers Meta's verification with `WHATSAPP_WEBHOOK_VERIFY_TOKEN`; `POST /webhooks/whatsapp` checks `X-Hub-Signature-256` with `WHATSAPP_APP_SECRET` (401 otherwise), stores the messages, answers 200, and runs the assistant after the response (`ctx.waitUntil`, keeping the database connection open). It waits 2.5 s and answers only the newest customer message, so a burst of messages gets one reply.
- The assistant (`assistant.ts`) is Claude (`WHATSAPP_ASSISTANT_MODEL`, default `claude-haiku-5-5`, effort `low`) with three tools: `buscar_productos` (public products of the store with price, sold out, variants and link), `crear_pedido` (the same checks as the web checkout, `placeWhatsAppOrder`) and `pasar_a_humano` (mode `human` plus a `whatsapp_handoff` bell notice). It gets the store's data, hours, payments and delivery fee, the owner's instructions and the last 40 messages. It never answers chats in `human` mode, with the assistant off, or for a store that isn't `ACTIVE`. A refusal or more than 6 model calls hands the chat over.
- Orders without an account: `orders.customer_id` is now nullable, with `orders.source` (`web` or `whatsapp`, web orders must have a customer) and `orders.whatsapp_conversation_id`. The buyer's phone is their WhatsApp number. The owner gets the usual email and bell notice (marked WhatsApp). When the store moves the order, the buyer gets a WhatsApp text instead of a bell notice (`tellBuyerAboutOrder`).
- Replies are free-form text, which WhatsApp allows only within 24 hours of the customer's last message. Outside it the owner's reply box is closed (409 `WHATSAPP_WINDOW_CLOSED`) and order updates are skipped; writing first would need an approved template.
- Owner API: `GET/PUT /api/whatsapp/stores/:storeId/channel` (only admins set `phoneNumberId`; `DELETE` unlinks, admins only), `GET /api/whatsapp/stores/:storeId/conversations`, `GET /api/whatsapp/conversations/:id` (marks it read), `POST .../messages` (the owner replies and the chat goes to `human`), `PATCH /api/whatsapp/conversations/:id` (`mode`).
- Settings: `WHATSAPP_APP_SECRET` (Meta app → App settings → Basic → App secret), `WHATSAPP_WEBHOOK_VERIFY_TOKEN` (any string you choose), `WHATSAPP_ACCESS_TOKEN` (the same System User token), `ANTHROPIC_API_KEY`. Unlike the order template notice, the assistant also runs in staging, since it only answers people who wrote first.
- Setup: set the secrets, link the number to a store at `/dashboard/whatsapp` as an admin (Phone number ID), then in the Meta app → WhatsApp → Configuration set the callback URL `https://api.chatelmarket.com/webhooks/whatsapp` and the verify token, and subscribe to `messages`. One Meta app has one callback URL, so production and staging can't both receive at once.

## Feature flags

Migration `0042_feature_flags`, `src/modules/feature-flags/`. Admins and super admins turn modules on for every store or only for some at `/dashboard/features` ("Funciones").

- Tables: `feature_flag` (one row per flag: `key`, `name`, `description`, `enabled_for_all`) and `store_feature_flag` (the stores that have it by themselves). A flag is on for a store when `enabled_for_all` is on or the store is in the list; turning the global switch off keeps the list.
- Adding a flag: add its key to `featureFlagKeys` (`modules/feature-flags/schemas.ts`) and a migration that inserts its row. Check it with `isFeatureEnabled(key, storeId)` or `requireFeature(actor, key, storeId)` (403 `FEATURE_DISABLED` for owners; admins pass so they can prepare a store).
- Admin API (403 for anyone else): `GET /api/feature-flags`, `GET /api/feature-flags/:key` (with its stores), `PATCH /api/feature-flags/:key` `{ enabledForAll }`, `PUT`/`DELETE /api/feature-flags/:key/stores/:storeId`.
- Owner API: `GET /api/feature-flags/mine` (the flags on for each of their stores; the dashboard hides menu items with it) and `GET /api/feature-flags/stores/:storeId`.
- `whatsapp`: the WhatsApp inbox and assistant. Without it, the owner doesn't see "WhatsApp" in the menu, its owner endpoints answer 403, and the assistant doesn't answer (incoming messages are still stored). The migration turns it on for stores that already linked a number. The order notice template and the buyer's `wa.me` button don't depend on it.

## Home page product lists

Both are public and show only active products of active stores; the web shows each as a carousel.

- `GET /api/featured/products` (up to 20): best rated first.
- `GET /api/featured/best-sellers` (up to 10): most units sold, all time, counting orders in `accepted`, `ready` or `completed`. Quantities are not exposed. The home section is left out until something sells.

## Payment methods and delivery fee

Migration `0036_payment_and_delivery_fee`. A store has `acceptsCash`, `acceptsTransfer` (at least one), `transferBanks` (up to 12 names) and `deliveryFee` (fixed, in the store currency; reset to 0 if the currency changes), edited under "Pagos y envío" in `/dashboard/store` through `PATCH /api/stores/:id`; all are public. `POST /api/orders` takes an optional `paymentMethod` (`transfer` or `cash`, saved on the order; 409 `PAYMENT_METHOD_UNAVAILABLE` if the store does not take it) and sets the order`s delivery fee to the store`s on delivery orders. The store can still change the fee while the order is pending. The cart offers only the methods every store in it takes, lists their banks and adds the fees to the total.

## Live notifications (SSE)

Owners see import results and store status changes without reloading: a toast, and a bell with an unread count in the dashboard.

- Migration `0034_notifications` adds the `notification` table and two triggers: a status change on `import_jobs` notifies the user who uploaded it (`import_progress` for queued/processing, born read and never listed; `import_review`, `import_failed`, `import_completed`), and a status change on `store` notifies its owner (`store_status`). Any code path, admin edit or cron that changes a status is covered.
- `GET /api/notifications` (the bell, or `?after=<id>` for polling), `POST /api/notifications/read` (`{ upTo? }`), and `GET /api/notifications/stream`, a Server-Sent Events stream authenticated by the session cookie. It sends `ready` (its id is the starting point), then a `notification` event per new row, looking at the database every 4 seconds. It closes after 2 minutes (a hard bound even if a disconnect goes unnoticed); EventSource reconnects by itself with `Last-Event-ID`, so nothing is lost.
- In the Worker, the stream keeps its own database connection until it ends (`keepDatabaseOpenUntil` in `db/client.ts`, closed through `ctx.waitUntil`). Its queries contain `now()`, which Hyperdrive never caches.
- The web app (`components/notifications.tsx`) opens the stream only while the tab is visible, catches up when the tab comes back, and polls every 15 seconds if the stream fails 3 times. The import pages reload a job as soon as its status changes and poll only every 20 seconds while the stream is open.
- The daily cron deletes only `import_progress` rows (after a day); every other notification is kept.
- The bell loads the latest 10 (`GET /api/notifications?limit=10`, `hasMore`) and "Cargar más notificaciones" asks for the next 10 with `?before=<oldest id>`. Opening the bell marks them read; nothing is deleted.
- Migration `0040_new_order_notifications`: a trigger on new `orders` notifies the store's owner (`order_new`, with the buyer's name, total and delivery or pickup); the order board checks its pending lane at once when one arrives.

Buyers get notices too (migration `0039_buyer_notifications`): a trigger on `orders` notifies the customer when the store moves their order (`order_status`: accepted, ready, completed, rejected; their own cancel isn't notified) or changes a pending order's total (`order_total`, with the delivery fee and adjustment note). `data` carries `orderId`, the store's name and slug, the status and the total. The provider (`NotificationsProvider`) is mounted once in the root layout and follows the session, so the stream survives navigation; the bell sits in the site header for every signed-in user and in the dashboard for everyone, customers included. "Mis pedidos" and an order's page reload when one of these arrives.

## Stock and final price

- **Stock.** `product.stock` is optional: `null` means the store doesn't track it. Placing an order locks the ordered products (`SELECT … FOR UPDATE`, in id order so concurrent orders never deadlock), refuses quantities above the stock with `409 OUT_OF_STOCK` (`details.items[]` gives each `productId` and `available`), and takes the units in the same transaction. Each line records what it took in `order_items.reserved_quantity`; rejecting or cancelling the order gives those units back once and resets it to 0. Stock moves don't touch the product's `updated_at`.
- **Agotado.** Public product responses (`GET /api/catalog/products/:id`, store catalog, marketplace search, suggestions, featured) carry `soldOut`: the store tracks stock and has 0. The exact count stays private. `product_search.sold_out` is kept by `refresh_product_search` (migration `0024`). The web shows an "Agotado" badge and disables "Agregar al carrito".
- **Final price.** An order has `subtotal` (its lines), `deliveryFee`, `adjustment` (negative for a discount, positive for an extra charge) with `adjustmentNote`, and `total` (a generated column, never negative). While an order is `pending`, its store (or an admin) sets them with `PATCH /api/orders/:id/pricing` `{ deliveryFee, adjustment, adjustmentNote }`; a non-zero adjustment needs a note, and after acceptance the endpoint answers `409 ORDER_PRICE_FINAL`. On the order board, "Aceptar" (or dragging to Aceptado) opens a dialog to confirm the total before accepting. Customers see "Total por confirmar" while pending and the final total after.

## Product variants

Migration `0025_product_variants` (run it on Neon: `pnpm db:migrate`).

- **Model.** `product_variant` holds a product's choices (sizes, colors, flavors): `name` (unique per product, ignoring case; the API checks it), optional `price` (null sells at the product's price) and optional `stock` (null: not tracked), in `position` order. A product without variants works exactly as before.
- **Editing.** `POST /api/stores/:id/products` and `PATCH /api/products/:id` take `variants: [{ id?, name, price?, stock? }]`, which replaces the whole list. A saved variant keeps its `id` (so carts holding it stay valid); one without an id is new, and one left out is deleted. With variants, `product.stock` is set to null: each variant keeps its own. `GET /api/products/:id` returns `variants`.
- **Public page.** `GET /api/catalog/products/:id` returns `variants: [{ id, name, price, soldOut }]` (price already resolved). A product with variants is `soldOut` only when every variant tracks stock and has none left; the search row (`product_search.sold_out`) follows the same rule, and variant names are searchable.
- **Orders.** Order items take `variantId`; a product with variants without one answers `409 VARIANT_REQUIRED`, and a variant of another product `409 PRODUCTS_UNAVAILABLE`. The same product can appear once per variant. Lines take the variant's price and stock (`OUT_OF_STOCK` details include `variantId`), copy `variant_name`, and name the line "Producto (Variante)", so emails, WhatsApp and the board need no change. Rejecting or cancelling gives the units back to the variant.
- **Importer.** Since migration `0035_import_item_variants`, imports group presentations of one product as variants (see "Import variants" below).

## Import variants

Migration `0035_import_item_variants` adds `import_items.group_id` and `variant_name` (both nullable, so older code ignores them).

- **Grouping.** Items with the same `group_id` become ONE product with a variant per item. The image prompt returns `variants` for one product shown in several sizes, weights, volumes, flavors or colors; a sheet can map a variant column (Tamaño, Presentación, Talla…); and items whose names differ only by a trailing quantity ("Café Las Flores 250 g" / "… 1 kg") are grouped in code (`modules/imports/grouping.ts`). It is conservative: no grouping across different codes, currencies or categories, with repeated variant names, or above 50 variants; such groups go back to separate products with the variant in the name.
- **Review.** A group shares its product fields (name, description, currency, code, category), action and match: editing them on one item edits all. Price, stock and the variant name are per item. `POST /api/imports/:id/groups { itemIds, name? }` groups items by hand, and `POST /api/imports/:id/ungroup { itemIds }` separates them (the variant goes back into the name; a group left with one item dissolves). Both return the job with its items. Missing or repeated variant names are flagged (`VARIANT_NAME`).
- **Confirm.** A group creates one product whose price is the lowest variant price and whose stock is null, plus its variants; an update merges variants by name (ignoring case, accents and spaces) and keeps the others. A group with one valid item left is written as a plain product. The plan's product limit counts products, and each product must fit `max_variants_per_product` (`409 PLAN_LIMIT_REACHED` naming the product). `confirm_result.variants` counts the variants written.

## Admin views

- `GET /api/products` (admin or super admin) lists the products of every store that is not deleted, with `storeName`. It takes the same parameters as a store's list, plus `storeId`.
- `GET /api/orders/admin` (admin or super admin) lists the orders of every store, archived ones included. It accepts `page`, `pageSize` (maximum 50), `status`, `storeId`, and `q` to search the client's name, phone or email.
- `GET /api/users` (super admin only) lists accounts with the stores each one owns. It accepts `page`, `pageSize` (maximum 100), `role`, and `q` to search the name or email. Roles and blocking use Better Auth's `/api/auth/admin/set-role`, `ban-user` and `unban-user`.

## Store approval and suspension

Only `ACTIVE` stores are public: their page, products, search results, featured lists and new orders. A new store is a `DRAFT` until its owner publishes it.

- `PATCH /api/stores/:id/status` takes `{"status":"ACTIVE"}` to publish or reactivate, or `{"status":"SUSPENDED","reason":"..."}` to suspend. The reason is public. A store's owner can only publish their own draft; everything else needs an admin or super admin. `PATCH /api/stores/:id` no longer changes the status.
- `GET /api/stores/slug/:slug` answers `403` `STORE_SUSPENDED` with `details.name` and `details.reason` for a suspended store, and `404` for a draft or closed one.
- `GET /api/stores` returns only active stores, except to admins, who can filter with `status`.

## Subscription expiry and suspension

Migration `0031_subscription_expiry`, `apps/api/src/modules/subscriptions/`. Owners pay by bank transfer, so admins register each payment.

- `owner_subscription.paid_until` is the end of the time paid for. Accepting an invitation pays one month from that day and records it in `subscription_payment`. The migration sets existing owners to `started_at + 1 month`.
- `GET /api/subscriptions` (admins): owners with plan, `paidUntil`, `status` (`CURRENT`, `EXPIRING` within 7 days, `EXPIRED`, `NONE`) and stores; filters `status` and `q`. `/dashboard/subscriptions` ("Suscripciones") shows it.
- `POST /api/subscriptions/:userId/payments` (admins) takes `{ months, amount?, paymentReference, note? }`. It adds the months to `paid_until`, or to now when it already passed, reactivates stores with `suspended_for_payment`, and emails the owner. An owner without a subscription gets the default plan. `GET` on the same path lists payments.
- The Worker's daily cron `0 14 * * *` (8:00 Managua) runs `runSubscriptionChecks`: reminder emails 7 days and 1 day before `paid_until`, then, once it passed, suspends the owner's `ACTIVE` stores with `suspended_for_payment = true` and emails them. `subscription_notice` keeps one row per owner, kind and `paid_until`, so each email goes out once per period (a failed email is retried on the next run). An admin can reactivate a suspended store as a courtesy; the run won't suspend it again for the same period.
- The public doesn't see the reason of a payment suspension (`details.reason` is null). An owner whose plan expired can't publish a draft (`409 SUBSCRIPTION_EXPIRED`). An admin suspending a store emails the owner with the reason.
- Emails are in `services/email/subscription.ts` (Resend). `SUPPORT_EMAIL`, optional, is their reply-to.

## Store stats

Migration `0033_store_stats`, `apps/api/src/modules/stats/`. Visits and orders per day for each store, at `/dashboard/stats` ("Estadísticas"): owners see their store, admins pick any store.

- The public store and product pages call `POST /api/stats/views` with `{ storeId, productId? }` once per page load (`components/view-tracker.tsx`), without cookies. Admins and the store's own owner aren't counted; bots and browsers without a user agent are ignored; views of stores or products that aren't public are ignored (`counted: false`).
- Counts are kept as one row per store and day in Nicaragua time (`store_daily_stat`: store views, product views, visitors), so the table grows by at most one row per store a day.
- Visitors: a visitor counts once per store and day by `store_visitor_seen`, keyed by an HMAC (with `BETTER_AUTH_SECRET`) of the day, store, IP and user agent, cut to 32 hex characters. No IP or user agent is stored, and keys differ per store and day. The daily cron deletes keys older than yesterday (`pruneVisitorKeys`). The visitor total over a period sums days, so someone who came on two days counts twice.
- `GET /api/stores/:id/stats?days=7|30|90` (owner or admin): every day of the period with zeros on quiet days, plus totals, orders received per day (from `orders`) and completed orders with their sales per currency.
- The counter is public, so anyone can inflate it with scripted requests; it is for guidance, not billing.

## Product category order

`PUT /api/stores/:id/product-categories/order` with `{ ids }` (every live category of the store, each once) numbers them 1, 2, 3… in one statement; a list that doesn't match answers `409 CATEGORY_ORDER_STALE`. New categories, by hand or from an import, go last. The public store page shows categories in this order. `/dashboard/products/categories` has up and down buttons, and admins can open it too, with a store picker.

## Owner walkthrough

The first time a store owner reaches `/dashboard` (right after onboarding), a guided tour opens (driver.js). It visits the summary, the store page (edit, cover and logo, publishing), products (new product, import, categories), orders, stats and plan usage, pointing at elements marked `data-tour="…"`. Steps live in `apps/web/lib/owner-tour.ts`; a step whose element isn't on screen is shown centered.

Finishing or closing it calls `POST /api/me/owner-tour`, which sets `user.owner_tour_seen_at` (migration `0036_owner_tour`, first date kept), so it doesn't open again on other devices. `GET /api/me` returns `ownerTourSeenAt`. The "Ver guía otra vez" buttons (summary page and sidebar) replay it. Owners who existed before the migration also see it once.

### Buyer walkthrough

The first time a signed-in customer (`CUSTOMER` only) reaches the home page, a shorter tour shows the search, the store directory, the cart, the bell, "Mis pedidos" and the account menu (steps in `apps/web/lib/customer-tour.ts`, mounted in the root layout). `POST /api/me/customer-tour` sets `user.customer_tour_seen_at` (migration `0039`); "Ver guía" in the account menu replays it. Both tours share `components/guided-tour.tsx`.

## Search

Public product search runs on Postgres full-text search (migration `0021`). The `product_search` table holds one row per product anyone may see: active, undeleted products of stores that are not deleted.

- Triggers on `product` (insert, update, delete), `product_category` (name or deletion) and `store` (name, slug, category or deletion) rewrite the affected rows in the same transaction as the change, through `refresh_product_search(ids)`. No write path can skip search, there is no sync worker, and a change is searchable as soon as it commits. Product triggers run once per statement, so an import of many products refreshes them in one pass.
- Each row has a weighted `tsvector`: name (A), category and SKU (B), store name (C), description (D). It holds both Spanish stems (`spanish` config) and the plain words, all lowercased and without accents (`unaccent`).
- `product_search_query(q)` turns what a visitor typed into a `tsquery`. Every word must match, as a prefix (`cami` finds `camisa`), by its Spanish stem (`camisas` finds `camisa`), or as a known word within its typo allowance (`fersa` finds `fresa`): none under 5 letters, one wrong, missing, extra or swapped letter from 5, two from 9. Known words live in `search_word`, so a typo lookup reads that list rather than every product. Spanish stop words such as `de` are skipped unless the query has nothing else.
- `relevance` sorts by `ts_rank_cd`, then by name. Category counts and price bounds are `GROUP BY` and `min`/`max` queries on the same filters.
- It needs the `unaccent` and `fuzzystrmatch` extensions. Both are trusted, so the database owner can create them, also on managed Postgres such as Neon.
- `pnpm search:reindex` rebuilds every row in one transaction, for when the document shape changes.
- The browser never queries the database: it searches through the API, and a future mobile app uses the same endpoint.

## Production migrations

Production migrations run automatically on every API deploy. The chatel-api Workers Build runs `pnpm run deploy` in `apps/api`, which runs `src/db/migrate-deploy.ts` and then `wrangler deploy`. If the migration fails, nothing is deployed and the old Worker keeps running.

- It connects with the build secret `MIGRATION_DATABASE_URL` (Workers & Pages → chatel-api → Settings → Build → Variables and secrets): Neon's direct host, without `-pooler`. It never reads `DATABASE_URL`, so a local `.env` can't migrate production by accident.
- All pending migrations run in one transaction, under an advisory lock, with `lock_timeout` 10 s so a blocked `ALTER TABLE` fails instead of stalling the site. A failed deploy can just be retried.
- Only builds of `main` migrate production, and only builds of `staging` migrate staging (`WORKERS_CI_BRANCH`). The script also reads the database's environment mark (see "Staging") and stops if the URL points at the other environment.
- It records rows in `drizzle.__drizzle_migrations` like `drizzle-kit migrate`. Drizzle only compares with the newest applied `created_at`, so a migration merged with an older `when` than one already applied would be skipped silently; this script stops the deploy instead. Fix it by giving that migration a `when` newer than the last one in `meta/_journal.json`.
- For a short while after the migration, the old API code runs on the new schema, and the web Worker deploys on its own. Write migrations so the running code keeps working: add columns and tables (nullable or with a default) in one deploy, and drop or rename them in a later deploy, after no code uses them.
- To see what is pending without applying it: `MIGRATION_DATABASE_URL=… pnpm --filter api db:migrate:deploy -- --check`.

## Staging

Staging is a second copy of the whole site, with fake data, for trying changes before they reach customers.

| | Production | Staging |
| --- | --- | --- |
| Web | https://chatelmarket.com (Worker `chatel-store`) | https://staging.chatelmarket.com (Worker `chatel-store-staging`) |
| API | https://api.chatelmarket.com (Worker `chatel-api`) | https://staging-api.chatelmarket.com (Worker `chatel-api-staging`) |
| Images | https://img.chatelmarket.com (R2 `chatel-public`) | https://img-staging.chatelmarket.com (R2 `chatel-public-staging`) |
| Private files | R2 `chatel-private` | R2 `chatel-private-staging` |
| Import queues | `chatel-imports`, `chatel-imports-dlq` | `chatel-imports-staging`, `chatel-imports-staging-dlq` |
| Database | Neon branch `production` (Hyperdrive `chatel-db`) | Neon branch `staging` (Hyperdrive `chatel-db-staging`) |
| Git branch that deploys | `main` | `staging` |

### How it is kept apart from production

- **Data.** The Neon branch `staging` was created *schema-only* from production: same tables, no customer rows. `apps/api/src/db/staging-seed.sql` loads fake stores, products and users (all `@staging.chatelmarket.com`). Its `neondb_owner` password was reset on that branch only, so staging credentials can't open production.
- **Environment mark.** The staging database carries `COMMENT ON DATABASE chatelstore IS 'chatel-environment=staging'`. `migrate-deploy.ts --target staging` refuses a database without it, and the production run refuses one with it, so a URL pasted into the wrong build fails instead of migrating the wrong database. The seed file checks it too.
- **Email.** Staging emails go to their real recipients. Seeded users (`@staging.chatelmarket.com`) have no mailbox, so mail to them bounces: use your own addresses for test accounts. To send every email to one address instead, set `EMAIL_REDIRECT_TO` (real recipients go in the subject). Staging sends from `staging@chatelmarket.com` with its own Resend key (sending only).
- **WhatsApp.** The Cloud API notice never runs when `APP_ENV=staging`, even with its secrets set.
- **Search engines.** The staging web build has `NEXT_PUBLIC_APP_ENV=staging`: `robots.txt` disallows everything, pages carry `noindex`, and every response has `X-Robots-Tag: noindex, nofollow`. The staging Workers have no `workers.dev` or preview URLs.
- **Access.** Put `staging.chatelmarket.com` behind Cloudflare Access (Zero Trust → Access → Applications → Self-hosted, allow your own emails). Leave `staging-api` outside Access: the browser calls it across origins and Access would block those requests; it has its own sign-in and no data worth protecting.

### Configuration

Each Worker's settings are in the `env.staging` block of its `wrangler.jsonc` (bindings, routes and non-secret vars). Secrets are set on the staging Worker itself (Workers & Pages → `chatel-api-staging` → Settings → Variables and secrets, or `wrangler secret put NAME --env staging`):

- `BETTER_AUTH_SECRET`, `DATABASE_URL` (staging branch, pooler host), `RESEND_API_KEY`: set.
- `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`: an R2 API token limited to `chatel-public-staging` and `chatel-private-staging`. Needed for image uploads.
- `ANTHROPIC_API_KEY`: optional; without it, image imports fail in staging.

The Workers Builds of the staging Workers watch the `staging` branch and run `pnpm run deploy:staging` in `apps/api` and `apps/web`. The API build has its own `MIGRATION_DATABASE_URL` (staging branch, direct host); the web build has `NEXT_PUBLIC_API_URL=https://staging-api.chatelmarket.com` and `NEXT_PUBLIC_APP_ENV=staging`.

### Promoting a change: staging → main

1. Merge the feature's pull request into `staging` (or push to `staging`). Both staging Workers build; the API build migrates the staging database first.
2. Try it on https://staging.chatelmarket.com.
3. Open a pull request from `staging` to `main` and merge it. Production builds the same commits and runs the same migrations.
4. If `main` gets a hotfix directly, merge `main` back into `staging` so they don't drift.

Migrations run on staging first, so a migration that fails there never reaches production. Still keep them backward compatible (see "Production migrations").

### Resetting staging data

Don't use Neon's "Reset from parent" on `staging`: it copies production's data. To start over, delete the branch and create it again from `production` with "Schema only", then:

1. Reset `neondb_owner`'s password on the new branch and update `DATABASE_URL` (Worker), `MIGRATION_DATABASE_URL` (build) and the `chatel-db-staging` Hyperdrive origin.
2. Run `COMMENT ON DATABASE chatelstore IS 'chatel-environment=staging';`.
3. Fill `drizzle.__drizzle_migrations` (one row per migration in `meta/_journal.json`, `created_at` = its `when`), so the deploy doesn't re-run migrations on the copied schema.
4. Run `apps/api/src/db/staging-seed.sql` in the Neon SQL editor on the `staging` branch.

Seeded users have no password and no mailbox, so "Olvidé mi contraseña" can't reach them: set `EMAIL_REDIRECT_TO` for a moment, or sign up with your own address.

## Repository

```text
chatel/
├── apps/
│   ├── web/          # Next.js, React, TypeScript, Tailwind, shadcn/ui
│   └── api/          # Hono API
├── packages/         # Shared packages, when needed
├── docker-compose.yml
├── AGENTS.md
└── package.json
```
