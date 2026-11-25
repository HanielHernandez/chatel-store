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

- `apps/web/.env.example` — copy to `apps/web/.env.local`. Next.js loads that file automatically. No variables are required yet.
- `apps/api/.env.example` — copy to `apps/api/.env` to override defaults. `PORT` defaults to `3001`. `DATABASE_URL` defaults to the local Docker database, `postgresql://chatel:chatel@localhost:5433/chatel`. `BETTER_AUTH_SECRET` has a local default that must be replaced in production. The seeded super admin is `admin@chatel.local` with password `chatel-local-admin`.

Authentication lives on the API at `/api/auth/*`. Public sign-up is disabled. A super admin is created by the database seed. A super admin can create admins, customers, and business owners. An admin can create customers and business owners. Nobody can create another super admin through the API.

Successful JSON responses use `{ "data": ... }`. Errors use `{ "error": { "code", "message" } }`. Better Auth keeps its own response shape on `/api/auth/*`.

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
