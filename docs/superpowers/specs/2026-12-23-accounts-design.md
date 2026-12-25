# Accounts and owned links

Status: plan approved 2026-12-23, with one change from the first draft: signing in is **required**, not optional.
Items marked *(call)* were settled while writing this up and can still be changed.

## Why

ZipLnk works, but a link belongs to nobody: history is a list of codes in one browser, and anyone who knows a
code can read its click count. Accounts give links an owner, which is what editing, deleting, private statistics
and using ZipLnk from a second device all need.

## What it does

| | Signed out | Signed in |
|---|---|---|
| Click a short link | works | works |
| Home page, API reference | open | open |
| Create a link | asked to sign in, then carries on with the same URL | works |
| See links and click counts | no | your own only |
| Change or delete a link | no | your own only |

Built in four parts, each released on its own:

1. **Accounts.** Clerk sign-in (Google or an emailed code), links owned by an account, delete a link.
2. **Managing links.** Change the destination or expiry, stop a link and start it again.
3. **Statistics per link.** Clicks per day, referring sites, device types. Owner only. No IP addresses stored.
4. **Trust.** Privacy and Terms pages, "report this link", a blocklist, and deleting an account deletes its links.

**Not included:** teams, paid plans, a custom domain, rate limits shared between servers.

**It has failed if** a click on a short link ever waits for Clerk, or someone can see or change a link they don't own.

## Part 1 in detail

- **Signing in happens on `/app`.** Signed out, the page shows the sign-in panel in place of the bar. A URL typed on
  the home page survives signing in. Clerk's script loads only on `/app`, so the home page stays as fast as it is. *(call)*
- **Existing links keep redirecting** but have no owner, so no account lists them. The browser's saved list goes away.
  A code is public, so it can't prove who made a link; an old link can be given an owner by hand in the database. *(call)*
- **Delete replaces Remove**, with a confirmation instead of Undo, because it now stops the link for everyone. *(call)*
- **A deleted code is never reused.** The row stays, with its destination and owner erased, so nobody can take over a
  code that is already printed or shared. *(call)*
- **The API stays public, with personal keys.** Clerk's account panel creates and revokes them. Without this, the
  documented `curl` calls would stop working. The free tier covers 1,000 new keys and 100,000 checks a month. *(call)*
- **The creation limit** (30 a minute) counts per account instead of per network address. *(call)*

### API

| Call | Change |
|---|---|
| `POST /api/v1/shorten` | needs a session token or API key; 401 without |
| `GET /api/v1/links` | new: your links, newest first; replaces `GET /api/v1/analytics` |
| `DELETE /api/v1/links/{code}` | new: 204; 404 when it isn't yours, the same answer as "doesn't exist" |
| `GET /{code}` | unchanged, no sign-in, never talks to Clerk |

### Data

`urls` gains a nullable `owner_id` (Clerk's user id) and an index on `(owner_id, created_at)`. The server's database
login keeps its current rights: read, insert and update, no delete. No name or email address is stored in our database.

### Screens

Figma, page "v4 — Link colours", frames "App signed out", "App signed in", "Link sheet — Delete confirmation" and
"Home — Pair, with accounts": https://www.figma.com/design/RWoGJVO8QnRVsqawHCNlan?node-id=43-111

### Constraints

- Clerk's production mode needs a domain we own. Until there is one, the site runs on Clerk's development mode:
  100 users at most, and Google's screen names a Clerk address.
- The Clerk secret key lives only in the API host's settings, never in the repository.
- The daily keepalive job called the endpoint that now needs sign-in; it switches to an unknown short code, which
  reaches the database too.
- Site copy that promises "no account" changes in the same release.

## Part 2 in detail

- **No separate pause.** A link already stops when its expiry passes, so "Stop now" sets the expiry in the past and a new
  expiry starts it again. No new column. The price: the old expiry date isn't restored. *(approved)*
- **Edit is a step inside the details sheet**, like the delete question. The current expiry is the first choice and is
  already selected, so changing only the address leaves the date alone. *(approved)*
- **"Stopped" replaces "Expired"**, because it covers both. *(approved)*
- **The short code can't be edited.** A new code would break links that are already shared. *(call)*
- `PATCH /api/v1/links/{code}` takes `long_url` and `expires_in_days` (0 stops, null never). Only sent fields change.
  Same checks as creating; 404 when it isn't yours, the same answer as "doesn't exist".

Figma: https://www.figma.com/design/RWoGJVO8QnRVsqawHCNlan?node-id=47-487

## Privacy (first half of part 4, moved ahead of statistics)

- **People can delete their account**, and its links go with it. *(decided: it's their right)*
- Clerk posts `user.deleted` to `POST /webhooks/clerk`. **The message is only a hint:** the API asks Clerk whether the
  account is really gone, and only a clear "no such user" deletes anything. Forged messages do nothing, and there is no
  signing secret to look after. Anything uncertain answers 409, so Clerk sends the message again later. *(call)*
- Links are retired exactly like a single delete: destination and owner erased, short code never reused.
- Known gap: a session or API key can outlive its account by about a minute, so a script creating links in that minute
  would leave one behind.
- **A Privacy page** in plain words, linked from the footer and the sign-in form. No cookie banner: the only cookies are
  Clerk's, for signing in and keeping bots out. Revisit both when statistics arrive.
- Not chosen: checking daily which owners still exist (pointing the API at another Clerk app would look like everyone
  left, and delete every link), our own "delete account" button (misses deletions made in Clerk's
  dashboard), and the page sending the message itself (works, but a dropped connection would lose it for good).
  Clerk's webhook stays the way in. *(decided)*

Figma: https://www.figma.com/design/RWoGJVO8QnRVsqawHCNlan?node-id=50-216

## Approaches considered

| Way | Trade-off |
|---|---|
| **Clerk's kit checks each request; ownership checked in our queries** (chosen) | Little code, and one place decides who owns what |
| Clerk plus Supabase row-level security, browser talks to the database | Drops the FastAPI layer that validates input and counts clicks |
| Writing our own token checks | No extra dependency, but security code to maintain, and API keys would need building |

## Testing

- API tests sign real tokens with a throwaway key: missing, expired, forged, wrong site, someone else's link.
- Browser tests replace Clerk's widget with a stand-in that hands over such a token, so they need no Clerk account.
- The real widget is checked by hand on the live site before the release is called done.
