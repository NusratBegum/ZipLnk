# Design

Minimal, Bitly-style dashboard (brief-pinned). Figma mockup: https://www.figma.com/design/RWoGJVO8QnRVsqawHCNlan
Source of truth for tokens: `frontend/src/index.css`.

- **Ground:** warm stone neutrals. Light `#FAFAF9` / surface `#FFFFFF`; dark `#0C0A09` / surface `#171412`.
- **Ink:** `#1C1917` (light) / `#F5F5F4` (dark). Muted and faint text tiers both pass 4.5:1 on surface and field (faint light `#736C67`).
- **Logo:** vermilion tile with a Z that finishes as a forward arrow (short link → destination). Glyph uses `--on-accent` (white on light, near-black on dark). Clear space = tile height; min 24px icon / 96px lockup.
- **Accent:** vermilion `#F2542D` (dark `#FF6B45`). Used only for the logo mark, the live-click dot, focus rings and selection; never for body text.
- **Primary action:** solid ink button (inverts in dark mode).
- **Type:** Geist Variable (UI), Geist Mono Variable (short codes and URLs only). Self-hosted via @fontsource.
- **Touch:** interactive elements are ≥44px below 640px, 36px with a pointer; primary button 52px.
- **Shape:** radii 10/12/14/16px; one soft offset shadow on the input card in light mode, none in dark.
- **Motion:** the one authored moment is the click badge bump when a new click lands; accordion opens with grid-rows 0fr→1fr. All motion respects `prefers-reduced-motion`.

## Figma file

- **Cover** page and index
- **Brand & Foundations:** logo usage, voice, colour tokens in both modes, contrast table, type scale, spacing/radius/elevation
- **Components:** 9 icons, Logo, Button, Copy Button, Click Badge, Theme Toggle, URL Input, Alias Field, Disclosure, Result Row, Link Card, Skeleton, Empty State, Header, Shorten Card. Every colour, padding and radius is bound to a variable.
- **Screens — Desktop (1440)** and **Screens — Mobile (390):** links, empty, invalid URL, alias conflict, each in Light and Dark (dark = same frame with the `Color` collection set to Dark)

Audit: `design/AUDIT.md`.
