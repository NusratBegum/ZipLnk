# Design

Premium, editorial SaaS minimalism (user-pinned brief, Nov 2026). Token source of truth: `frontend/src/index.css`.
The Figma file (https://www.figma.com/design/RWoGJVO8QnRVsqawHCNlan) documents the previous v1 look and has not been updated to this direction yet.

## Palette: two tones
- **Neutrals (charcoal/zinc):** light `#FFFFFF` bg, `#F6F6F7` field/hover, ink `#0B0B0D`, muted `#52525B` (7.7:1), faint `#6B6B74` (5.3:1). Dark `#0A0A0B` bg, `#141416` field, ink `#EDEDEF`, muted `#A1A1AA`, faint `#8A8A93` (5.8:1).
- **Accent: safety orange, focus and errors only.** Light `#C2410C` (5.2:1 on white, so it works as error text), dark `#FF5F1F` (6.5:1). It is never decoration, never a button fill, never the logo.
- **Borders:** hairlines at low opacity: `rgb(10 10 11 / 0.09)` light, `rgb(255 255 255 / 0.08)` dark; the command bar uses the 0.16/0.14 "strong" step. No shadows anywhere.

## Type
- **Geist Variable** for UI; **JetBrains Mono Variable** for anything that is literally a link (short codes, hosts, counts). Both self-hosted.
- **Hero:** 48px mobile / 80px desktop, leading 0.92, tracking −0.04em, set left in 8 of 12 columns; the supporting copy sits bottom-right in the remaining 4 (asymmetric, left-heavy).
- **Micro text:** 11px, medium, uppercase, `tracking-wider`, muted or faint. Used for the lede, column headers, section labels and meta. Error messages are 12px sentence case so they stay readable.

## Shape and layout
- **Radius ≤ 6px everywhere:** `rounded-md` (6) for containers and controls, 4–5px for the inner button and logo tile.
- **Command bar:** one bordered container. The URL input, with the Shorten button inside its right edge, and the alias row expands inside the same container (grid-rows 0fr→1fr). Focus and errors turn the border and a 1px ring orange.
- **Links feed:** a semantic `<table>` with hairline rows on ≥640px; below that, a stacked list (no horizontal scroll).
- **Hover reveal:** the row copy action fades and slides in (opacity + transform only). It hides only on devices with a fine pointer (`@media (hover:hover) and (pointer:fine)`) and also appears on keyboard focus; on touch it is always visible.
- **Touch:** controls are ≥44px below 640px.

## Motion
Accordion 300ms, copy reveal 200ms, click-count nudge 450ms, all `cubic-bezier(0.16,1,0.3,1)`; all off under `prefers-reduced-motion`.

Audit of the v1 look: `design/AUDIT.md`.
