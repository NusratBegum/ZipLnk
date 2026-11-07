# ZipLnk

A URL shortener in the spirit of Bitly: paste a long URL, get a short `/{code}` link that 302-redirects and counts every click.

- **Backend:** FastAPI, SQLModel (async SQLAlchemy), Pydantic v2, PyTest. SQLite locally, Supabase Postgres in production.
- **Frontend:** React 19 + TypeScript (strict), Vite, Tailwind CSS v4, Motion. Dark/light mode, live click counts.
- **Design:** [Figma mockup](https://www.figma.com/design/RWoGJVO8QnRVsqawHCNlan), tokens in `DESIGN.md`.

## Run it

```bash
cd backend && pip install -r requirements.txt && uvicorn app.main:app --reload
```

```bash
cd frontend && npm install && npm run dev
```

Open http://localhost:5173. API docs at http://localhost:8000/docs.

```bash
cd backend && pytest
```

## API

| Method | Path | What it does |
|---|---|---|
| `POST` | `/api/v1/shorten` | Body `{long_url, custom_alias?, expires_in_days?}` → `201` link. `409` alias taken, `422` invalid input. |
| `GET` | `/api/v1/analytics?codes=a&codes=b` | Links + click counts (optionally only those codes), newest first. |
| `GET` | `/{short_code}` | `302` to the long URL and counts the click. `404` if unknown or expired. |
| `GET` | `/health` | Liveness check. |

## Backend layout

```
backend/app/
  config.py    Settings (pydantic-settings, reads .env)
  database.py  Async engine, session factory, get_session dependency
  models.py    URL table (unique index on short_code)
  schemas.py   Request/response models + input validation
  crud.py      All queries: create (with collision retry), resolve+count, list
  routes.py    HTTP layer only: status codes, error mapping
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
4. **Rate-limit `POST /shorten`** per IP so a spammer can't fill the code space.

## Not built yet

Auth (Supabase Auth), per-user link ownership, rate limiting, caching, Alembic migrations, link deletion, expiry in the UI.
