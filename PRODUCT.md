# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
React + Vite + Tailwind CSS frontend; FastAPI + SQLModel backend; Supabase (Postgres) for production DB. Set by the user.

## Users
Everyday people who need a short link to share right now (chat, social, email). They arrive with a long URL on the clipboard and want a short one back in seconds, then occasionally check how many clicks it got.

## Product Purpose
ZipLnk turns a long URL into a short `/{code}` link that 302-redirects and counts every click. Success: paste, shorten, copy in under five seconds; return later and see click counts.

## Positioning
No clutter: one input, an optional custom alias, and a private list of your links on every device after a quick sign-in. (Also a portfolio project for its author.)

## Capabilities and Constraints
- Shorten http(s) URLs (max 2048 chars) to a random 6-char Base62 code, or a custom alias (3–32 chars, `A–Z a–z 0–9 _ -`).
- Alias conflicts return 409 and must be explained plainly.
- Optional expiry in days (API supports it; UI may omit).
- Sign-in (Clerk: Google or an email code) is required to create, list, edit or delete links. Opening a short link never needs an account.
- An owner can change where a link goes and when it expires, or stop it and start it again; the code, QR and clicks stay.
- An owner sees a link's clicks per day, the sites they came from and phone / tablet / computer, for the last 30 days. Link previews and bots aren't counted.
- Never stored or logged: IP address, country, browser name, full address of the previous page, time of a click.
- Deleting a link stops it for everyone, and its code is never reused. Deleting an account does this to all its links.
- A Privacy page says what is kept, where, and how to delete it. No ads, no trackers, no cookie banner. Any new stored data, cookie or host must be added there.

## Brand Commitments
Name: **ZipLnk**. "Link colours" (approved Dec 2026): the browser's own link blue, visited purple and a yellow short link, on large flat rounded panels; Archivo with its width axis for UI and headings, JetBrains Mono for URLs and code. Details in `DESIGN.md`. Dark and light mode required.

## Evidence on Hand
No testimonials, user counts, or metrics exist. Do not fabricate any.

## Product Principles
1. The input is the product: nothing competes with paste-and-shorten.
2. Copy must be one click and confirm itself.
3. Errors say what to fix, in the user's words.
4. Private by default: you only see your own links.

## Accessibility & Inclusion
WCAG 2.1 AA: keyboard reachable, visible focus, AA contrast in both themes, respects reduced motion.
