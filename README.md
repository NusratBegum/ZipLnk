# ZipLnk

A URL shortener in the spirit of Bitly: paste a long URL, get a short `/{code}` link that 302-redirects and counts every click.

- **Backend:** FastAPI, SQLModel (async SQLAlchemy), Pydantic v2, PyTest. SQLite locally, Supabase Postgres in production.
- **Frontend:** React 19 + TypeScript (strict), Vite, Tailwind CSS v4, shadcn/ui (Button, Badge, Tabs on Radix), Motion. Landing page, dashboard, API reference and 404 page; dark/light mode, live click counts.
- **Live:** site https://ziplnk-eight.vercel.app · API https://ziplnk.fastapicloud.dev ([docs](https://ziplnk.fastapicloud.dev/docs))
- **Design:** [Figma](https://www.figma.com/design/RWoGJVO8QnRVsqawHCNlan) is the source of truth; tokens and rules in `DESIGN.md`.

## Run it

```bash
cd backend && uv sync && uv run fastapi dev
```

```bash
cd frontend && npm install && npm run dev
```

Open http://localhost:5173 (landing), `/app` (dashboard), `/reference` (API reference). OpenAPI docs at http://localhost:8000/docs.

## Test it

```bash
cd backend && uv run pytest
```

```bash
cd frontend && npm test
```

```bash
cd frontend && npm run e2e
```

- **`pytest`:** API, data layer, collisions, rate limiter.
- **`npm test`:** Vitest unit tests for the frontend helpers.
- **`npm run e2e`:** Playwright, real Chromium. It starts an isolated API (fresh SQLite, port 8001) and the Vite app (port 5174), then runs:
  - **api:** contract, redirects, click counting, validation, privacy, CORS, docs
  - **desktop** (1440×900) and **mobile** (Pixel 7): every page, the full shorten → copy → live click flow, errors, navigation, theme, no console errors, no horizontal scroll, ≥44px touch targets
  - **rate-limit:** runs last, because it exhausts the per-client budget

There are no accounts yet, so there is no login to test. The suite covers the access rules that exist instead: only the frontend origin passes CORS, analytics answers only for codes the caller already holds, and creates are rate-limited.

## Deploy

- **Frontend → Vercel** (project `ziplnk`, root `frontend/`). Every push to the production branch deploys. `VITE_API_URL` is set in the project and baked in at build time; `vercel.json` rewrites every path to `index.html` so `/app`, `/reference` and `/not-found` load.
- **Backend → FastAPI Cloud** (app `ziplnk`): `cd backend && uv run fastapi cloud deploy`. Env: `BASE_URL`, `FRONTEND_URL`, `CORS_ORIGINS`, plus `DATABASE_URL` from the Supabase integration. `DATABASE_USER` / `DATABASE_PASSWORD` (secret) swap its credentials for the least-privilege `ziplnk_app` role.
- **Database → Supabase** (project `ziplnk`, us-east-1). Schema, role and RLS: `backend/supabase/0001_create_urls.sql`.

## API

| Method | Path | What it does |
|---|---|---|
| `POST` | `/api/v1/shorten` | Body `{long_url, custom_alias?, expires_in_days?}` → `201` link. `409` alias taken, `422` invalid input, `429` over the per-client limit (30/min by default, `Retry-After` header). |
| `GET` | `/api/v1/analytics?codes=a&codes=b` | Click counts for the given codes (required, up to 100), newest first. Never lists links it was not asked about. |
| `GET` | `/{short_code}` | `302` to the long URL and counts the click. Unknown or expired: browsers are redirected to the site's `/not-found` page, API clients get a JSON `404`. |
| `GET` | `/health` | Liveness check. |

## Frontend layout

```
frontend/src/
  main.tsx              Route table (/, /app, /reference, 404) + MotionConfig
  pages/                Home (landing), Dashboard (the app), Reference, NotFound
  components/ui/        shadcn/ui Button, Badge, Tabs re-pointed at ZipLnk tokens
  components/site.tsx   Navbar, Footer, Reveal, SectionHeading, CodeSamples, FlowDiagram
  components/link-kit.tsx  Shared by app and landing: LinkRow, Telemetry, CopyButton, NodeRail…
  lib/                  api client + types, formatting, theme, cn()
frontend/e2e/           Playwright suite (api, desktop, mobile, rate-limit)
```

## Backend layout

```
backend/app/
  config.py    Settings (pydantic-settings, reads .env)
  database.py  Async engine, session factory, get_session dependency
  models.py    URL table (unique index on short_code)
  schemas.py   Request/response models + input validation
  crud.py      All queries: create (with collision retry), resolve+count, list
  routes.py    HTTP layer only: status codes, error mapping, rate-limit dependency
  ratelimit.py Per-client sliding-window limiter (in-process)
  main.py      App factory: CORS, error handlers, lifespan, routers
```

### Design decisions

- **Short codes:** 6 random Base62 chars from `secrets` (62⁶ ≈ 56.8 billion). The DB's unique index is the source of truth: on a collision the insert fails atomically and we retry with a new code (5 attempts, then `503`). A custom alias conflict returns `409`.
- **Redirect hot path:** a single `UPDATE urls SET click_count = click_count + 1 WHERE short_code = ? AND not expired RETURNING long_url`. One indexed round trip that both counts and resolves, and the in-SQL increment never loses concurrent clicks.
- **302, not 301:** browsers cache 301s and would skip the server, so clicks would go uncounted.
- **Validation:** only `http`/`https`, max 2048 chars, no whitespace/control chars, no links back to ZipLnk itself, aliases `^[A-Za-z0-9_-]{3,32}$` minus reserved words (`api`, `docs`, ...).

## What about 1 million requests per second?

This codebase won't do that on one box, and no single FastAPI process will. The design keeps the path open:

1. **Cache the redirect.** Put Redis (or a CDN edge KV) in front: `short_code → long_url`. Links never change, so the hit rate is near 100% and the DB drops out of the read path.
2. **Stop writing per click.** Push click events to a queue (Redis stream/Kafka) and batch-increment counts every few seconds. Today each click is a DB write, which caps throughput.
3. **Scale horizontally.** The app is stateless: run many Uvicorn workers behind a load balancer, and Postgres read replicas plus a connection pooler (Supabase's PgBouncer) for the rest.
4. **Share the rate limit.** `POST /shorten` is already limited per client, but the counters live in each process; move them to Redis so the limit holds across instances.

## Not built yet

Auth (Supabase Auth), per-user link ownership, caching, Alembic migrations (schema changes go through `backend/supabase/` for now), CI, link deletion, expiry in the UI, Privacy/Terms pages.
