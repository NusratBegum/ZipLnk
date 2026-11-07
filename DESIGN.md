# Design

Premium, editorial SaaS minimalism (user-pinned brief, Nov 2026). Token source of truth: `frontend/src/index.css`.
The Figma file (https://www.figma.com/design/RWoGJVO8QnRVsqawHCNlan) documents the previous v1 look and has not been updated to this direction yet.

## Palette: neutrals + two signals
- **Neutrals (charcoal/zinc):** light `#FFFFFF` bg, `#F6F6F7` field/hover, ink `#0B0B0D`, muted `#52525B` (7.7:1), faint `#6B6B74` (5.3:1). Dark `#0A0A0B` bg, `#141416` field, ink `#EDEDEF`, muted `#A1A1AA`, faint `#8A8A93` (5.8:1).
- **Safety orange = focus and errors only.** Light `#C2410C` (5.2:1 on white, so it works as error text), dark `#FF5F1F` (6.5:1). Never decoration, never a button fill, never the logo.
- **Emerald = live and success only:** the pulsing click dot, click counts, the "Copied!" state and ripple. Dark `#34D399` (emerald-400, 10.3:1); light `#047857` (emerald-700, 5.5:1), because emerald-400 on white is unreadable.
- **Borders:** hairlines at low opacity: `rgb(10 10 11 / 0.09)` light, `rgb(255 255 255 / 0.08)` dark; the command bar uses the 0.16/0.14 "strong" step. No shadows anywhere.

## Type
- **Geist Variable** for UI; **JetBrains Mono Variable** for short links (`tracking-tight`, neutral-200 in dark).
- **Headline:** "Shorten a link." 32/40px, tracking −0.04em. No subtitle; the explanation lives in the input placeholder at 12px.
- **Long URLs:** 12px, truncated, neutral-500 in light; dark uses `--faint` because neutral-500 is 4.2:1 on the dark background (under AA).

## Layout
- One 600px column.
- **Command bar:** the link icon is absolutely positioned in the left padding; the `/alias` toggle and the Shorten button sit inside the right edge. The button is `bg-neutral-100 text-black text-xs font-semibold px-4 py-2 rounded-md`, hover to white in dark (neutral-200 in light, where white would vanish). The alias row expands inside the same bar.
- **Result tray:** attached under the bar. It slides out from behind it (bar `z-10`, tray `z-0`) with a spring: opacity 0→1, y −18→0, scale 0.96→1.
- **Your links:** compact cards: favicon tile (first letter of the host), mono short link, faded truncated destination, live click badge, Copy. New cards spring in and the list re-flows with `layout`.
- **Link graph:** a decorative SVG in the "Your links" header. Two endpoints joined by a curve, one waypoint per link (max 3), and an emerald packet travelling along it. Hovering draws the full path. `aria-hidden`.
- Radius ≤ 6px. Hairline borders, no shadows (the live dot's 6px glow is the one exception).
- **Touch:** every control is ≥44px below 640px. On phones the Copy label hides to an icon until it shows "Copied!".

## Motion (motion/react + CSS)
- **Springs:** stiffness 420, damping 30, used for the result tray, card entry and the copy↔check icon swap.
- **Copied:** an emerald ripple (scale 0.15→2.4, opacity 0.35→0 over 0.9s); the label reverts after 1.5s.
- **Live dot:** a neon ping every 1.8s. The click count nudges when it changes.
- **Accordion:** grid-rows over 300ms.
- `prefers-reduced-motion` disables the ping, the nudge, the graph packet and the path draw.

Audit of the v1 look: `design/AUDIT.md`.
