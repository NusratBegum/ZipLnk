# Design

Minimal, Bitly-style dashboard (brief-pinned). Figma mockup: https://www.figma.com/design/RWoGJVO8QnRVsqawHCNlan
Source of truth for tokens: `frontend/src/index.css`.

- **Ground:** warm stone neutrals. Light `#FAFAF9` / surface `#FFFFFF`; dark `#0C0A09` / surface `#171412`.
- **Ink:** `#1C1917` (light) / `#F5F5F4` (dark). Muted and faint text tiers both pass 4.5:1 on surface and field (faint light `#736C67`).
- **Accent:** vermilion `#F2542D` (dark `#FF6B45`). Used only for the logo mark, the live-click dot, focus rings and selection; never for body text.
- **Primary action:** solid ink button (inverts in dark mode).
- **Type:** Geist Variable (UI), Geist Mono Variable (short codes and URLs only). Self-hosted via @fontsource.
- **Shape:** radii 10/12/14/16px; one soft offset shadow on the input card in light mode, none in dark.
- **Motion:** the one authored moment is the click badge bump when a new click lands; accordion opens with grid-rows 0fr→1fr. All motion respects `prefers-reduced-motion`.
