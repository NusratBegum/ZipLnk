# ZipLnk

[![Live site](https://img.shields.io/badge/live-ziplnk--eight.vercel.app-0000ee)](https://ziplnk-eight.vercel.app)
[![API docs](https://img.shields.io/badge/API-OpenAPI%20docs-551a8b)](https://ziplnk-b8ba9033.fastapicloud.dev/docs)

**Short links that report back.** Paste a URL, get a 6-character link, and watch every click land as it happens. Free with a quick sign-in, no tracking pixels: a 302 and a counter.

**[Try it live →](https://ziplnk-eight.vercel.app/app)** · [Landing page](https://ziplnk-eight.vercel.app) · [API reference](https://ziplnk-eight.vercel.app/reference) · [Figma](https://www.figma.com/design/RWoGJVO8QnRVsqawHCNlan)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/hero-dark.png">
  <img alt="ZipLnk landing page: the headline 'Short links that report back.' above a long URL that runs down a diagonal into a short link with three clicks" src="docs/hero-light.png">
</picture>

## What it does

- **Shorten** any http(s) URL into a random 6-character code, or pick your own alias.
- **Watch clicks arrive live:** the dashboard refreshes counts every 5 seconds while the tab is open.
- **See where clicks come from:** clicks per day for the last 30 days, the top sites that sent them, and phone, tablet or computer.
- **Share anywhere:** copy in one tap, or download a print-ready QR code.
- **Set an expiry** (1, 7 or 30 days); expired links stop redirecting.
- **Change your mind:** send a link somewhere else, or stop it and start it again. The short link and its QR code stay the same.
- **Leave whenever you like:** deleting your account deletes your links too. [What is kept, in plain words](https://ziplnk-eight.vercel.app/privacy).
- **Your links, on every device:** sign in with Google or an email code. Only you can see or delete your links; anyone can open them.
- **Script it:** the app is a client of the same public JSON API.

<p align="center"><img alt="Demo: a URL is typed and shortened, the link is copied, two clicks arrive live, and the link's details open with its QR code" src="docs/demo.gif" width="720"></p>

Built mobile-first: every page is checked at phone size in CI, with 44px touch targets.

<img alt="ZipLnk on a phone: the landing page, the app with three links, and the link details sheet with its QR code and Edit button" src="docs/mobile.png">

## Architecture

```mermaid
flowchart LR
  U([Browser]) -- "pages: /, /app, /reference, /privacy" --> V["Vercel<br/>React 19 + Vite static build"]
  U -- "sign in" --> C["Clerk<br/>accounts and sessions"]
  U -- "create, list, edit, delete links<br/>with a session token" --> A["FastAPI on FastAPI Cloud<br/>async SQLModel"]
  U -- "GET /code" --> A
  A -- "302 Location" --> U
  A -- "asyncpg through Supabase's pooler<br/>least-privilege role" --> D[("Supabase Postgres<br/>urls and link_clicks tables, RLS on")]
  A -. "public keys to check tokens" .-> C
  C -. "account deleted" .-> A
  G["GitHub Actions"] -. "CI on every push" .-> A
  V -. "daily schedule: keepalive ping" .-> A
```

| Layer | Stack |
|---|---|
| Frontend | React 19, TypeScript (strict), Vite, Tailwind CSS v4, shadcn/ui on Radix, Motion |
| Backend | FastAPI, SQLModel (async SQLAlchemy), Pydantic v2, uv |
| Accounts | Clerk (Google or email code) |
| Data | Supabase Postgres (SQLite locally and in tests) |
| Quality | PyTest, Vitest, Playwright, GitHub Actions |
| Hosting | Vercel (site), FastAPI Cloud (API), Supabase (database) |

## Engineering decisions

**One short transaction per redirect.** A click runs `UPDATE urls SET click_count = click_count + 1 WHERE short_code = ? AND not expired RETURNING id, long_url`, then adds one to the day's total and commits both together. One indexed update both counts the click and finds the destination, and the in-SQL increment never loses a click under concurrency (an e2e test fires 20 clicks at once and expects exactly 21).

**Daily totals, not a row per click.** Statistics are one row per link, day, site and kind of device, with a count. The table stays small and quick to read, and there is nothing about a visitor to protect: no IP address, no time of day, no full address of the previous page. The price is that it can't answer a question nobody planned for, such as which hour is busiest or how many different people clicked. A link records at most 100 sites a day and counts the rest as `other`, so made-up site names can't fill the database. Link previews and bots are recognised by the name they give themselves and aren't counted; one that pretends to be a browser is.

**302, not 301.** Browsers cache a 301 and skip the server next time, so repeat clicks would go uncounted. Every redirect is a 302 with `Cache-Control: no-store`.

**Collisions are the database's job.** Codes are 6 random Base62 characters from `secrets` (62⁶ ≈ 56.8 billion). A unique index decides; on a collision the insert fails atomically and the API retries with a new code (5 attempts, then `503`). A taken custom alias is a clean `409`, never a silent overwrite.

**Sign-in guards your links, not your visitors.** Creating, listing, editing and deleting need a Clerk session token, which the API verifies itself against Clerk's public keys and accepts only from the site's own address. The redirect never touches Clerk, so short links stay fast and keep working if sign-in is down. Someone else's link and a missing link give the same `404`, so nobody can probe for codes.

**Deleted codes are never reused.** Deleting a link erases its destination, owner and statistics but keeps the code reserved. A printed QR code can stop working; it can never start pointing at a stranger's page.

**Stopping a link is just an expiry.** There is no separate "paused" state: stopping sets the expiry in the past, and picking a new one starts the link again. The redirect keeps its one condition and the table keeps its columns. The stop is dated a day back, so a phone whose clock runs behind doesn't show a stopped link as working.

**Deleting an account deletes its links, on Clerk's word only.** Clerk announces a deleted account to `POST /webhooks/clerk`. Anyone could post there, so the message is treated as a hint: the API asks Clerk whether the account is really gone, and only a clear "no such user" erases anything. A forged message, an outage or a wrong key deletes nothing, there is no signing secret to manage, and Clerk retries until it gets a yes.

**Least privilege in production.** The API connects as `ziplnk_api`, a login that can read, insert and update the `urls` and `link_clicks` tables and delete only from `link_clicks`, and Supabase's public Data API is locked out by row-level security. Its password was generated without being printed and stored only as a deploy secret; Postgres received just its SCRAM hash.

**Abuse limits.** Creates are rate-limited per account (sliding window, 30 a minute, `429` with `Retry-After`). URLs are validated at the boundary: http(s) only, at most 2048 characters, no whitespace or control characters, no links back to ZipLnk, and reserved words can't be aliases. The app checks the basics before sending, so common mistakes get a plain-language message without a round trip.

**Incident: the API hung on its first quiet week.** Supabase's free tier paused the database after a week without traffic, and the API hung for two minutes per request (HTTP 524). Two fixes followed:
- **Fail fast:** database connections now time out after 10 seconds, so a request gets an error instead of hanging.
- **Keepalive:** a daily Vercel schedule calls `frontend/api/keepalive.js`, which queries the database through the API so it never goes a week without traffic. (A first version ran on GitHub Actions and stopped when the account's Actions runs were blocked; Vercel already hosts the site, so the job moved there.)

**No layout shift.** The landing page's demo once grew and shrank as it played, pushing the page and making menu jumps land under the header. It now plays once and reserves its final size, and an e2e test fails if anything below it moves.

**Accessible by default.**
- Touch targets are at least 44px on phones, enforced in tests.
- Motion respects `prefers-reduced-motion`.
- The details sheet is a native `<dialog>`, which gives focus trapping, Esc and focus return for free.
- Status changes are announced to screen readers.
- Light and dark themes switch with a crossfade.

## Tests

| Suite | Tool | Covers | Count |
|---|---|---|---|
| API and data layer | PyTest | sign-in checks, ownership, editing, deleting, account deletion, redirect counting under concurrency, daily statistics, bots, collisions and retry, expiry, validation, rate limiter, hosted-Postgres URL handling | 102 |
| Frontend logic | Vitest | URL normalising and checking, formatting, expiry labels, error messages | 6 |
| End to end | Playwright, real Chromium | API contract, CORS and ownership rules, every page on desktop (1440×900) and a phone (Pixel 7), the full shorten → copy → live click flow, sign-in and expired sessions, QR download, editing, stopping and restarting a link, deleting with a confirmation, the Privacy page and its no-cookies promise, no console errors, no sideways scroll, touch-target sizes, the statistics step, rate limiting | 83 |

CI runs all three on every push ([workflow](.github/workflows/ci.yml)). Playwright starts its own API on a fresh SQLite file and its own Vite server, so it never touches production data. Clerk is replaced by a stand-in that signs tokens with a key made for each run; the API verifies them for real.

## Run it locally

Needs Python 3.13+ with [uv](https://docs.astral.sh/uv/), Node 22+, and a free [Clerk](https://clerk.com) app for sign-in. The tests need no Clerk account.

Copy each `.env.example` to `.env` and fill in the two Clerk keys: the secret key in `backend/.env`, the publishable key in `frontend/.env`.

```bash
cd backend && uv sync && uv run fastapi dev
```

```bash
cd frontend && npm install && npm run dev
```

Open http://localhost:5173 (landing), `/app` (the app), `/reference` (API reference), `/privacy`. Interactive API docs are at http://localhost:8000/docs. If you ran an earlier version, delete `backend/ziplnk.db` first: links now have an owner.

```bash
cd backend && uv run pytest
```

```bash
cd frontend && npm test
```

```bash
cd frontend && npm run e2e
```

## API

Everything under `/api/v1` needs `Authorization: Bearer <token>`: a session token from the site, or a personal API key (`ak_…`) made in the account panel. Without one: `401`. (Running your own copy? Switch on user API keys in your Clerk app first.)

| Method | Path | What it does |
|---|---|---|
| `POST` | `/api/v1/shorten` | Body `{long_url, custom_alias?, expires_in_days?}` → `201` with the link. `409` alias taken, `422` invalid input, `429` over the per-account limit (`Retry-After` header). |
| `GET` | `/api/v1/links?limit=100&offset=0` | Your links with their click counts, newest first. |
| `GET` | `/api/v1/links/{short_code}/stats` | The last 30 days (UTC): `{clicks, days, sources, devices}`. `404` if it isn't yours or doesn't exist. |
| `PATCH` | `/api/v1/links/{short_code}` | Body `{long_url?, expires_in_days?}` → `200` with the link. Only what you send changes; `0` days stops the link, `null` means it never expires. `404` if it isn't yours or doesn't exist. |
| `DELETE` | `/api/v1/links/{short_code}` | `204`. The link stops working for everyone and its code is never reused. `404` if it isn't yours or doesn't exist. |
| `GET` | `/{short_code}` | `302` to the long URL and counts the click (not for link previews and bots). Unknown or expired: browsers go to the site's not-found page, API clients get a JSON `404`. |
| `GET` | `/health` | Liveness check. |

## Deploy

- **Site → Vercel** (project `ziplnk`, root `frontend/`). Every push to the production branch deploys. `VITE_API_URL` and `VITE_CLERK_PUBLISHABLE_KEY` are baked in at build time; `vercel.json` sends every path to `index.html` so deep links load.
- **API → FastAPI Cloud** (app `ziplnk`): `cd backend && uv run fastapi cloud deploy`. Settings: `BASE_URL`, `FRONTEND_URL`, `CORS_ORIGINS`, `DATABASE_URL` (Supabase's session pooler, no credentials in it), `DATABASE_USER` / `DATABASE_PASSWORD` (secret) for the `ziplnk_api` login, and `CLERK_SECRET_KEY` (secret). In Clerk, add a webhook endpoint `<api>/webhooks/clerk` for the `user.deleted` event only.
- **Database → Supabase** (project `ziplnk`, us-east-1). Schema, role and RLS: [`backend/supabase/`](backend/supabase/). Later changes: [`supabase/migrations/`](supabase/migrations/). Daily totals live in `link_clicks`, added by `20261227000000_link_clicks.sql`; run it before deploying an API that counts them.

## Project layout

```
backend/app/
  routes.py      HTTP only: status codes, error mapping, rate-limit dependency
  auth.py        Who is calling: Clerk session token or API key to a user id; is an account gone
  crud.py        Every query: create (collision retry), resolve-and-count, daily totals, list, edit, delete
  schemas.py     Request/response models and input validation
  models.py      The urls table (unique short_code, owner) and link_clicks (daily totals)
  visitor.py     Bot or not, kind of device, sending site: all that is read about a visitor
  database.py    Async engine (SQLite or hosted Postgres), sessions
  ratelimit.py   Per-account sliding-window limiter
  config.py      Settings from the environment
  main.py        App factory: CORS, error handlers, lifespan, routers
frontend/src/
  pages/         Home (landing), Dashboard (the app), Reference, Privacy, NotFound
  components/    link-kit (rows, live counts, copy), link-sheet (details, QR, edit, delete), link-stats (chart and rankings), site chrome, shadcn/ui
  lib/           API client and types, formatting, theme
frontend/e2e/    Playwright suites: api, desktop, mobile, rate-limit
```

Design tokens, type and motion rules: [`DESIGN.md`](DESIGN.md). Product context: [`PRODUCT.md`](PRODUCT.md).

## Scaling to a million requests a second

One FastAPI process won't do that, but nothing in the design blocks it:

1. **Cache the redirect.** Put Redis or an edge key-value store in front of `short_code → long_url`. Entries only need clearing when a link is edited, deleted or expires, so the database leaves the read path.
2. **Stop writing per click.** Queue click events and increment counts in batches every few seconds; today every click is a database write.
3. **Scale out.** The API is stateless, so it can run many instances behind a load balancer, with read replicas and the connection pooler for the database.
4. **Share the rate limit.** Counters live in each process today; move them to Redis so the limit holds across instances.

## Roadmap

- **A short custom domain.** Today's links are longer than they should be.
- **Redis** for the rate limiter and a redirect cache.
- **Alembic migrations.**
- **Trust:** a Terms page, a way to report a link, a blocklist.

---

Built by [Nusrat Begum](https://github.com/NusratBegum).
