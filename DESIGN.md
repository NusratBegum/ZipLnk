# Design

Premium, editorial SaaS minimalism (user-pinned brief, Nov 2026). Token source of truth: `frontend/src/index.css`.
Figma (v3 launch kit): https://www.figma.com/design/RWoGJVO8QnRVsqawHCNlan
- **Site — Home:** landing page. Navbar, hero with live "try it" demo, product mockup, four features with real mockups, how it works plus redirect flow diagram, API samples, CTA, footer. Desktop 1440 and mobile 390, light and dark, plus a mobile menu-open frame.
- **Site — API & 404:** API reference written from `backend/app/schemas.py` and `routes.py`, and a branded not-found page.
- **Screens (app):** the dashboard (links / empty / error), desktop and mobile, light and dark.
- **Components:** 17 product components, 11 site components that use shadcn/ui's API (Button `variant`×`size`, Badge, Tabs, plus Code Block, Navbar, Footer, Browser Chrome, Section Heading, Step, Flow Diagram, Mobile Menu), and 17 icons. Every fill, stroke and text is bound to a variable or style, and descriptions name the code location.
- **Motion:** Framer Motion storyboards, spec table and reference code. Components are prototyped (hover, Copy → Copied! → reset after 1.5s, alias toggle, tabs, focus), and Home has scroll-to-section and mobile menu flows.
- Figma Code Connect needs an Organization/Enterprise plan, so it is not enabled.
- Placeholders before launch: the `ziplnk.app` domain, Privacy and Terms copy, and the backend's 404 still returning JSON instead of the designed page.

## Palette: neutrals + two signals
- **Neutrals (charcoal/zinc):** light `#FFFFFF` bg, `#F6F6F7` field/hover, ink `#0B0B0D`, muted `#52525B` (7.7:1), faint `#6B6B74` (5.3:1). Dark `#09090B` bg, `#111113` field, ink `#EDEDEF`, muted `#A1A1AA`, faint `#8A8A93` (5.8:1).
- **Safety orange = focus and errors only.** Light `#C2410C` (5.2:1 on white, so it works as error text), dark `#FF5F1F` (6.5:1). Never decoration, never a button fill, never the logo.
- **Emerald = live and success only:** telemetry nodes and counts, the `201` tag, the "Copied!" badge and ripple. Dark `#34D399` (emerald-400, 10.3:1); light `#047857` (emerald-700, 5.5:1), because emerald-400 on white is unreadable.
- **Borders:** hairlines at low opacity: `rgb(10 10 11 / 0.09)` light, `neutral-800/80` dark; the command bar uses the stronger step (16% ink / `neutral-700/80`). No shadows anywhere.

## Type
- **Inter Variable** (user-pinned) for UI labels and headings, hierarchy by weight: 700 for the H1, 600 for section labels, wordmark and button, 400 for body. Features `cv11` (single-storey a) and `ss03`.
- **JetBrains Mono Variable** for everything that is data or system output: URLs, short codes, the host, counts, ages, status tags (`201`, `302 · tracked`), keyboard hints, validation patterns.
- **Headline:** "Shorten a link." 32/40px, Inter 700, `tracking-tighter`. It is the only sentence on the page; everything else is a label, a value or a tag.
- **Long URLs:** 12px, truncated, neutral-500 in light; dark uses `--faint` because neutral-500 is 4.2:1 on `#09090b` (under AA).

## Layout
- One 640px column. Dark surfaces are pitch black `#09090b` with `neutral-800/80` hairlines; light is white with 9% ink hairlines. No shadows, no gradients.
- **Command bar:** the mono URL input has an absolutely positioned link icon, with `/alias` and Shorten inside the right edge. A mono status line below shows `302 · tracked`, or the error, and keyboard hints (`/` focus, `↵` shorten). "/" focuses the bar from anywhere on the page.
- **Result tray:** attached under the bar with a `201` tag. It slides out from behind it (bar `z-10`, tray `z-0`).
- **Links:** one bordered panel with divided rows, not floating cards. Each row: file glyph (folded corner + host initial, no network fetch) · mono short code over a faded truncated URL · mono age · live telemetry · copy.
- **Node rail:** the section transition between "Links" and the total telemetry. A hairline with one node per link (max 4) and an emerald packet travelling along it; hover brightens it. `aria-hidden`.
- Radius ≤ 6px. Every control is ≥44px below 640px.

## Motion (motion/react + CSS)
- **Physics:** `{ type: 'spring', bounce: 0.1, duration: 0.45 }` everywhere.
- **Prepending a link:** the panel and its rows animate with `layout`, so existing rows glide down while the new row eases in from above (measured: 408→462px over ~350ms, no jump).
- **Copy → "Copied!":** the button's width morphs via `layout`, the icon and label cross-fade with a slight blur, an emerald border and tint appear, and a ripple fades out. It resets after 1.5s.
- **Telemetry:** an emerald node pings every 1.8s next to each mono count; the count nudges when it changes.
- `prefers-reduced-motion` disables the ping, the nudge, the rail packet and the accordion slide.

## Engineering
- The frontend is TypeScript (`strict`, `noUncheckedIndexedAccess`). API types mirror `backend/app/schemas.py`. `npm run build` runs `tsc --noEmit` before `vite build`.

Audit of the v1 look (historical): `design/AUDIT.md`.
