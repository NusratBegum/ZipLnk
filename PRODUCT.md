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
No signup, no clutter: one input, an optional custom alias, and a personal history kept in this browser. (Also a portfolio project for its author.)

## Capabilities and Constraints
- Shorten http(s) URLs (max 2048 chars) to a random 6-char Base62 code, or a custom alias (3–32 chars, `A–Z a–z 0–9 _ -`).
- Alias conflicts return 409 and must be explained plainly.
- Optional expiry in days (API supports it; UI may omit).
- History = links created in this browser only (codes in localStorage); click counts fetched from `GET /api/v1/analytics?codes=...`.
- No accounts yet (Supabase Auth is a future option, undecided).

## Brand Commitments
Name: **ZipLnk**. Premium, editorial SaaS minimalism (user-pinned Nov 2026): charcoal/zinc neutrals with safety orange only for focus/errors and emerald only for live/success states; radii no larger than 6px; hairline borders, no shadows; Inter (weight contrast) for UI and JetBrains Mono for data. Dark and light mode required.

## Evidence on Hand
No testimonials, user counts, or metrics exist. Do not fabricate any.

## Product Principles
1. The input is the product: nothing competes with paste-and-shorten.
2. Copy must be one click and confirm itself.
3. Errors say what to fix, in the user's words.
4. Private by default: you only see your own links.

## Accessibility & Inclusion
WCAG 2.1 AA: keyboard reachable, visible focus, AA contrast in both themes, respects reduced motion.
