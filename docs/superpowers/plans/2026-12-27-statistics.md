# Link Statistics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner of a short link sees its clicks per day, where they came from and on what kind of device, for the last 30 days.

**Architecture:** A click adds one to a daily total (`link_clicks`: link, day, source, device) in the same transaction that counts it today. One owner-only endpoint shapes 30 days for the site. The details sheet gets a Statistics step next to Edit.

**Tech Stack:** FastAPI, SQLModel/SQLAlchemy async (SQLite locally, Postgres live), React 19, Tailwind v4, Playwright. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-27-statistics-design.md` · Figma node `52:216`

## Global Constraints

- Never stored or logged: IP address, country, browser name, full address of the previous page, time of day.
- Days are UTC. The window is 30 days including today.
- Link previews and bots are not counted, in the statistics or the total.
- At most 100 sites per link per day; the rest are counted as `other`.
- A bad or missing header never breaks a redirect.
- Only the owner reads statistics; anyone else gets the same 404 `Link not found` as for an unknown link.
- Follow the ponytail rules: smallest complete change, reuse what is there, comment only the why, in one line.
- Copy uses the site's curly apostrophes (`aren’t`). Touch targets are at least 44px. Colours come from the theme tokens.
- Never touch the live database, `main`, `frontend/vercel.json` or any deployment. Do not push.
- Commits end with the two attribution lines given in the dispatch.

## Review Focus

- A person whose phone model contains "bot" (`CUBOT_X19`) is counted. → Task 1
- A nonsense `Referer` (`http://[`, `about:blank`, 5,000 characters) still redirects and counts as `direct`. → Task 1
- A bot on a stopped or unknown link gets the same 404 as a person. → Task 1
- Statistics that fail to load say so and can be tried again; the sheet is never stuck. → Task 2
- A very long site name on a 320px phone is cut short, and nothing scrolls sideways. → Task 2

---

### Task 1: Count and read statistics on the server

**Files:**
- Create: `backend/app/visitor.py`, `supabase/migrations/20261227000000_link_clicks.sql`
- Modify: `backend/app/models.py`, `backend/app/crud.py`, `backend/app/routes.py`, `backend/app/schemas.py`
- Test: `backend/tests/test_api.py`, `frontend/e2e/api.spec.ts`

**Interfaces — Produces:**
- `visitor.is_bot(user_agent: str) -> bool`, `visitor.device(user_agent: str) -> str`, `visitor.source(referer: str) -> str`
- `models.LinkClicks`: table `link_clicks`, primary key `(url_id → urls.id, day: date, source: str(100), device: str(8))`, `clicks: int`
- `crud.resolve(session, short_code, now=None) -> str | None` reads only; `crud.resolve_and_count(session, short_code, source="direct", device="computer", now=None) -> str | None`
- `crud.clicks_since(session, short_code, owner_id, since: date) -> Sequence[LinkClicks] | None` (`None`: not theirs)
- `GET /api/v1/links/{short_code}/stats` → `{"clicks": 28, "days": [{"day": "2026-11-28", "clicks": 0}, …30 entries, oldest first], "sources": [{"name": "linkedin.com", "clicks": 12}, …], "devices": [{"name": "phone", "clicks": 17}, …]}`

- [ ] **Step 1: Write the failing tests** in `test_api.py`

```python
PHONE = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36"
TABLET = "Mozilla/5.0 (Linux; Android 15; SM-X910) AppleWebKit/537.36 Chrome/140.0 Safari/537.36"
LAPTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15"

@pytest.mark.parametrize(("agent", "kind"), [
    (PHONE, "phone"), (TABLET, "tablet"), (LAPTOP, "computer"), ("", "computer"),
    ("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Instagram 350.0", "phone"),
    ("Mozilla/5.0 (iPad; CPU OS 12_2 like Mac OS X) Mobile/15E148", "tablet"),
    ("Mozilla/5.0 (Linux; Android 9; CUBOT_X19) AppleWebKit/537.36 Mobile Safari/537.36", "phone"),
])  # every one of these is a person: is_bot is False and device == kind

BOTS = ["WhatsApp/2.23.20.0 A", "facebookexternalhit/1.1 Facebot Twitterbot/1.0", "TelegramBot (like TwitterBot)",
        "Slackbot-LinkExpanding 1.0", "Slack-ImgProxy 0.19", "LinkedInBot/1.0", "SkypeUriPreview Preview/0.5",
        "Mozilla/5.0 (compatible; Googlebot/2.1)", "meta-externalagent/1.1"]  # is_bot is True for each

@pytest.mark.parametrize(("referer", "site"), [
    ("https://www.linkedin.com/feed/?x=1", "linkedin.com"), ("https://l.instagram.com/?u=1", "instagram.com"),
    ("https://t.co/abc", "x.com"), ("https://lnkd.in/abc", "linkedin.com"), ("https://News.Example.co.uk/a", "news.example.co.uk"),
    ("android-app://com.google.android.gm/", "com.google.android.gm"), ("https://m.me/x", "m.me"),
    ("", "direct"), ("about:blank", "direct"), ("http://[", "direct"), ("http://localhost:3000/", "direct"),
    ("https://" + "a" * 5000 + ".com/", "direct"), ("https://exa<b>mple.com/", "direct"),
])  # source(referer) == site
```

API behaviour, each its own test:
- `test_statistics_count_day_site_and_device`: three visits (two PHONE from LinkedIn, one LAPTOP with no referer) → `clicks == 3`; `days` has 30 entries, the last is today in UTC with 3, the rest 0; `sources == [linkedin.com 2, direct 1]`; `devices == [phone 2, computer 1]`; the link's `click_count == 3`.
- `test_previews_and_bots_are_sent_on_but_not_counted`: a `BOTS` visit gets 302 to the right place, `click_count == 0`, `clicks == 0`; on a stopped link it gets 404.
- `test_a_nonsense_referer_never_breaks_a_redirect`: `Referer` values `http://[` and 5,000 characters → 302, counted as `direct`.
- `test_made_up_sites_are_capped`: `monkeypatch.setattr(crud, "MAX_SOURCES", 2)`; visits from a.com, b.com, c.com, d.com, a.com → sources `a.com 2, b.com 1, other 2`, in that order (a site already counted that day keeps its own row; `other` is always last).
- `test_only_the_five_biggest_sites_are_named`: seven sites → five named, then `other` with the sum of the rest, always last.
- `test_only_the_last_30_days_are_shown`: rows inserted for 29 and 30 days ago → only the first appears.
- `test_statistics_are_private`: another account and an unknown code both get 404 `{"detail": "Link not found"}`; add the path to the existing 401 test.
- `test_deleting_removes_statistics`: after `DELETE`, and after an account deletion, `select count(*) from link_clicks` is 0 for that owner's links and unchanged for someone else's.
- Extend `test_concurrent_clicks_are_not_lost`: the statistics also say 20.

In `frontend/e2e/api.spec.ts`: add `GET /links/x/stats` to the signed-out and ownership tests, and one test that a visit with a `Referer` shows up in the owner's statistics.

- [ ] **Step 2: Run** `cd backend && UV_SYSTEM_CERTS=1 uv run pytest -q` → the new tests fail (no `app.visitor`, no route).

- [ ] **Step 3: `visitor.py`.** Pure functions, no I/O.
  - `is_bot`: one case-insensitive pattern covering `bot` (not preceded by `cu`), `crawl`, `spider`, `preview`, `facebookexternalhit`, `whatsapp/`, `slack-imgproxy`, `meta-external`. In-app browsers (Instagram, Facebook, Pinterest) are people.
  - `device`: tablet before phone; Android without `Mobile` is a tablet. An iPad that asks for desktop sites looks like a Mac and counts as a computer: say so in a `shortcut:` comment.
  - `source`: only `http`, `https` and `android-app` addresses; lower-case host; drop one leading `www.`, `m.`, `mobile.`, `l.`, `lm.` or `out.` when a dot remains after it; `t.co` → `x.com`, `lnkd.in` → `linkedin.com`; anything that isn't a dotted host name of at most 100 characters is `direct`.

- [ ] **Step 4: `models.py` and `crud.py`.** `MAX_SOURCES = 100`. In `resolve_and_count`, the existing `UPDATE … RETURNING` also returns the link's id; when it finds a link, the same transaction runs one insert:

```python
# Other sites this link already has today. "other" itself doesn't use up a place.
taken = select(func.count(distinct(col(LinkClicks.source)))).where(same link, same day, source.not_in([source, "other"])).scalar_subquery()
insert(LinkClicks).values(url_id=…, day=…, device=device, clicks=1,
    source=case((taken < MAX_SOURCES, literal(source, String(100))), else_="other"),
).on_conflict_do_update(index_elements=[url_id, day, source, device], set_={"clicks": LinkClicks.clicks + 1})
```

  `insert` is the PostgreSQL or SQLite dialect's, by `session.get_bind().dialect.name`. `day` is the UTC date of `now`. `_retire` deletes the rows of the links it retires, in the same transaction.

- [ ] **Step 5: `schemas.py` and `routes.py`.** The redirect uses `crud.resolve` for bots and `crud.resolve_and_count` for everyone else. `sources` and `devices` are sorted by clicks (largest first), then name, with `other` last. No SQL in `routes.py`.

- [ ] **Step 6: The migration file.** Table as above with `clicks integer not null`; row level security on; `revoke all … from anon, authenticated`; `grant select, insert, update, delete … to ziplnk_app`; one policy for `ziplnk_app`, like `backend/supabase/0001_create_urls.sql`. Do not run it anywhere but the local Postgres.

- [ ] **Step 7: Run** `uv run pytest -q` (SQLite) and the Postgres script named in the dispatch (the same tests on a real local Postgres). Both all pass. Then `cd frontend && npx playwright test --trace off --project api` passes.

- [ ] **Step 8: Commit** "Count clicks per day, site and device".

---

### Task 2: The Statistics step in the details sheet

**Files:**
- Create: `frontend/src/components/link-stats.tsx`
- Modify: `frontend/src/lib/api.ts`, `frontend/src/components/link-sheet.tsx`, `frontend/src/pages/Dashboard.tsx`
- Test: `frontend/e2e/ui.spec.ts`

**Interfaces:**
- Consumes: the `/stats` response of Task 1.
- Produces: `interface LinkStats { clicks: number; days: Array<{ day: string; clicks: number }>; sources: NamedClicks[]; devices: NamedClicks[] }`, `apiStats(getToken, code): Promise<LinkStats>`; `<Statistics link titleId load onBack />`; `LinkSheet` prop `onStats: (code: string) => Promise<LinkStats>`; steps `'stats' | 'viewed'` beside `'edit' | 'edited'`.

**What it looks like** (Figma `52:216`): the sheet's last row becomes three equal buttons, *Statistics*, *Edit link*, *Delete*. The step has, top to bottom: heading `Statistics /code` (built like `Edit /code`, gets the focus); "Last 30 days" with the count in large type, and "All time" with `click_count` on the right; the chart; two columns, *Came from* and *Devices*, one below the other under 340px; the note `Days are in UTC. Link previews and bots aren’t counted.`; a full-width *Back* button.

- Names: `direct` → "Direct or unknown", `other` → "Other", `phone` / `tablet` / `computer` → "Phone" / "Tablet" / "Computer". Site names are plain text, cut with an ellipsis, full name in `title`.
- Chart: 30 bars in `bg-visited`, 2px apart, 4px rounded tops, square on a 1px `line` baseline; a day with no clicks draws nothing. Only the highest bar carries its number; first and last date below (`28 Nov`, `27 Dec`, formatted in UTC).
- One tooltip (`3 clicks`, then the date) follows the nearest bar on pointer move or tap, and the arrow keys when the chart has the focus; it stays inside the sheet at both ends. A visually hidden table holds all 30 days.
- No recent clicks: "No clicks" and `Share the link and its clicks show up here, day by day.`, no chart, lists or note.
- Loading: the count's place says "Loading…" and Back works. Failed: the message from the API client in the usual error style, and a *Try again* button.
- Back returns to the details with the focus on *Statistics*, as Edit does.

- [ ] **Step 1: Write the failing tests** in `ui.spec.ts`. Clicks are made with `request.get(short_url, { maxRedirects: 0, headers: { 'User-Agent': …, Referer: … } })`.
  - `app: statistics show days, sites and devices`: three phone clicks from `https://www.linkedin.com/`, one laptop click without a referer → heading focused; "4 clicks"; `linkedin.com` 3, `Direct or unknown` 1; `Phone` 3, `Computer` 1; the hidden table has 30 rows and the last says 4; focus the chart, press End or ArrowLeft/ArrowRight → the tooltip shows `4 clicks`; Back → *Statistics* has the focus; `expectTouchTargets`, `expectNoHorizontalScroll`.
  - `app: a link without clicks says so`: "No clicks", the hint, no chart.
  - `app: statistics that fail to load can be tried again`: first `/stats` call answers 500 → `Server error. Try again.`; *Try again* → the numbers. Uses `consoleErrors` like the failed-edit test.
  - `app: a very long site name fits a small phone`: viewport 320×568, a 90-character host → no sideways scroll in the dialog.
  - Update tests that count or name the sheet's buttons.
- [ ] **Step 2: Run** `npx playwright test --trace off -g statistics` → they fail (no button).
- [ ] **Step 3: Implement** the client function, `link-stats.tsx`, the step in `link-sheet.tsx` and `onStats` in `Dashboard.tsx`. Plain elements and Tailwind, no chart library.
- [ ] **Step 4: Run** `npm run typecheck && npm test && npx playwright test --trace off` → all pass.
- [ ] **Step 5: Commit** "Show a link's statistics in its details".

---

### Task 3: Say what is now stored

**Files:** Modify `frontend/src/pages/Privacy.tsx`, `frontend/src/pages/Reference.tsx`, `README.md`, `PRODUCT.md`, `DESIGN.md`; Test `frontend/e2e/ui.spec.ts`

**Interfaces — Consumes:** the endpoint of Task 1 and the behaviour of Task 2.

- [ ] **Step 1: Extend the tests.** The privacy test expects the *Clicks* row to contain `phone, tablet or computer`; the reference test expects a heading `GET /api/v1/links/{short_code}/stats`.
- [ ] **Step 2: Run** `npx playwright test --trace off -g "privacy|reference"` → they fail.
- [ ] **Step 3: Privacy page**, exact copy:
  - *Clicks* row: `Daily totals for each link: how many, which site they came from, and phone, tablet or computer.`
  - *When someone opens your link*: `ZipLnk adds one to that day’s total for the link, along with the site they came from and whether they used a phone, tablet or computer. It doesn’t save who they are, where they are or the time they clicked.`
  - *Deleting it*, one link: `One link: open it in the app and choose Delete. Its destination and statistics are erased, and it stops working right away.`
  - `UPDATED` = `27 December 2026`
- [ ] **Step 4: API reference**: a section after `GET /links` (id `stats`, listed in `SECTIONS`) with a `DocTable` of the response fields: 30 days in UTC, at most five named sites plus `other`, bots not counted, 404 if it isn't yours.
- [ ] **Step 5: Docs.** README: feature bullet, diagram (`create, list, edit, delete links` stays), a short design-decision paragraph on daily totals instead of a row per click, API table row, project layout (`visitor.py`, `link-stats`), real test counts, database paragraph (new migration), roadmap without per-link analytics. PRODUCT.md: capability, and what is never stored. DESIGN.md: Figma node `52:216`, bars are "visited" purple.
- [ ] **Step 6: Run** `npm run typecheck && npx playwright test --trace off -g "privacy|reference"` → pass.
- [ ] **Step 7: Commit** "Document link statistics and what they store".

---

Release (by the controller, after the final review, with the person's OK for the live table): apply the migration, deploy the API, publish the site, measure the redirect before and after, check live with the test account.
