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

`pnpm db:up` starts PostgreSQL 19 and waits until it accepts connections. `pnpm db:down` stops it. Data stays in the `postgres_data` Docker volume. The database is published on port 5433 so it does not collide with another Postgres already using 5432.

`pnpm db:migrate` applies the Drizzle migrations, including the Better Auth tables. `pnpm db:seed` creates the local super admin when that email does not already exist.

| App        | URL                          |
| ---------- | ---------------------------- |
| Web        | http://localhost:3000        |
| API        | http://localhost:3001        |
| API health | http://localhost:3001/health |

Run one app with `pnpm dev:web` or `pnpm dev:api`.

## Scripts

| Script            | Purpose                              |
| ----------------- | ------------------------------------ |
| `pnpm dev`        | Start the web app and the API        |
| `pnpm dev:web`    | Start only the web app               |
| `pnpm dev:api`    | Start only the API                   |
| `pnpm db:up`      | Start local PostgreSQL               |
| `pnpm db:down`    | Stop local PostgreSQL                |
| `pnpm db:migrate` | Apply database migrations            |
| `pnpm db:seed`    | Create the local super admin         |
| `pnpm build`      | Build both apps                      |
| `pnpm start`      | Run the production builds            |
| `pnpm lint`       | Check formatting and lint with Biome |
| `pnpm format`     | Format the repo with Biome           |
| `pnpm typecheck`  | Typecheck both apps                  |
| `pnpm test`       | Test the API                         |

## Environment

Copy an example file only when you need to override a default. Do not commit real secrets.

- `apps/web/.env.example` — copy to `apps/web/.env.local`. Next.js loads that file automatically. `NEXT_PUBLIC_API_URL` defaults to `http://localhost:3001`. `NEXT_PUBLIC_MAP_TILE_URL` defaults to OpenStreetMap tiles for the store location map.
- `apps/api/.env.example` — copy to `apps/api/.env` or `apps/api/.env.local`. Values in `.env.local` override `.env`. `PORT` defaults to `3001`. `DATABASE_URL` defaults to the local Docker database, `postgresql://chatel:chatel@localhost:5433/chatel`. `BETTER_AUTH_SECRET` has a local default that must be replaced in production. The seeded super admin is `admin@chatel.local` with password `chatel-local-admin`. `RESEND_API_KEY` and `RESEND_FROM_EMAIL` are required when a new store email does not already belong to an account; the API emails that account a random password. Store logo and banner uploads use `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`, `R2_BUCKET`, and `R2_PUBLIC_URL`.

Authentication lives on the API at `/api/auth/*`. Anyone can create an account at `/register` (`POST /api/auth/sign-up/email` with `{ name, email, password }`). A public sign-up always gets the `CUSTOMER` role. If the body includes `role`, the API rejects the request with `400 FIELD_NOT_ALLOWED`. A customer's dashboard shows only `/dashboard/orders` ("Mis pedidos"). Orders don't exist in the API yet, so that page shows an empty history. A super admin is created by the database seed. A super admin can create admins, customers, and business owners. An admin can create customers and business owners. Nobody can create another super admin through the API.

Password reset uses Better Auth's built-in endpoints. The web page `/forgot-password` sends `POST /api/auth/request-password-reset` with `{ email, redirectTo }`. `redirectTo` must be on a trusted origin (`WEB_ORIGIN`). The response is the same whether or not the account exists. The API emails the link through Resend (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`). If email is not configured or sending fails, the API logs the error and sends nothing. The link opens `GET /api/auth/reset-password/:token` on the API, which checks the token and redirects to `/reset-password?token=…` on the web, or to `?error=INVALID_TOKEN`. That page sends `POST /api/auth/reset-password` with `{ token, newPassword }`. A token lasts 1 hour and works once. A reset signs the user out of all sessions.

`GET /api/categories` and `GET /api/stores` are public. Both accept `page`, `pageSize` (maximum 100), `sort` (`order`, `name`, `createdAt`, or `updatedAt`), and `order` (`asc` or `desc`). Stores also accept `categoryId`. A list response is `{ "data": { "items", "page", "pageSize", "total" } }`. `sort=order` sorts by each record's `sortOrder`.

A store's `openingHours` is a list of day groups that share the same hours, or `null` if the store hasn't given them: `[{ "days": ["monday", "tuesday", "wednesday", "thursday", "friday"], "open": "08:00", "close": "17:00" }]`. Times are `HH:MM` in the store's local time. A day in no group is closed. A `close` earlier than `open` means the store closes the next day. The API rejects:

- a group with no days or a repeated day
- a day that appears in more than one group
- equal opening and closing times
- an overnight group that closes after the next day opens

The API returns days in order, Monday to Sunday. Migration `0003_opening_hours_groups` converted the old per-day format.

`POST /api/uploads` accepts a logo or banner image for an admin, super admin, or business owner. The file must be a JPEG, PNG, or WebP of at most 5 MB. The API stores it with the S3 client in the configured R2 bucket and returns the public URL.

An admin invites a store owner with `POST /api/owner-invites`. The email contains a link to `/onboarding?token=...`. The token is signed with the invited email address and expires after 24 hours. The invited person creates a `BUSINESS_OWNER` account, then finishes the store in the same wizard through `POST /api/stores/onboarding`. After the store is saved, the owner is sent to the dashboard, where they see that store, its orders, a blank products page, and their profile. `GET /api/stores/mine` returns only the signed-in user's stores. The location step can save `latitude` and `longitude` from the map. Both may be omitted. An update that does not send coordinates leaves the saved point unchanged. Updating or deleting a store requires an admin, a super admin, or that owner user. Delete sets `deletedAt`, and those records leave the public lists. A category that still has stores cannot be deleted. New stores default to status `DRAFT`. Creating, updating, and deleting a category requires an admin or super admin.

Successful JSON responses use `{ "data": ... }`. Errors use `{ "error": { "code", "message" } }`. Better Auth keeps its own response shape on `/api/auth/*`. The API allows the web origin to call `/api/*` with credentials.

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
