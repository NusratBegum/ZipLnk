# Design

**Link colours** (approved Dec 2026). Token source of truth: `frontend/src/index.css`.
Figma, page "v4 — Link colours": https://www.figma.com/design/RWoGJVO8QnRVsqawHCNlan?node-id=38-20 (Home, app and phone frames; light and dark app). Account screens: [node 43:111](https://www.figma.com/design/RWoGJVO8QnRVsqawHCNlan?node-id=43-111). Editing and stopping a link: [node 47:487](https://www.figma.com/design/RWoGJVO8QnRVsqawHCNlan?node-id=47-487). Privacy: [node 50:216](https://www.figma.com/design/RWoGJVO8QnRVsqawHCNlan?node-id=50-216). Statistics: [node 52:216](https://www.figma.com/design/RWoGJVO8QnRVsqawHCNlan?node-id=52-216). Older pages in the file show the previous look.

## The idea
A browser already has colours for links: blue before you click, purple after. ZipLnk counts clicks, so those two colours are the brand and they mean something. A short link is blue until its first click, then purple. Yellow is the short link itself.

The logo is a Z that ends in an arrow, and the main layout is the same Z: the long URL on top, a diagonal, the short link at the bottom pointing out.

## Colour
| Token | Light | Dark | Used for |
|---|---|---|---|
| `bg` | `#EFEEFA` | `#0B0929` | the page |
| `surface` | `#FFFFFF` | `#16133D` | lists, tables, inputs, the details sheet |
| `ink` / `muted` | see `index.css` | see `index.css` | text |
| `link` | `#0000EE` | lighter blue | unclicked links, primary buttons, the logo on the page |
| `visited` | `#551A8B` | lighter purple | links with at least one click, statistics bars |
| `error` | red | light red | error text and borders only |
| `night` | `#0A0833` | `#05031A` | code panels, footer |

Constants in both themes: `flood` `#0000EE` (hero), `flood-visited` `#551A8B` (clicks panel), `route` `#5757FF` (the diagonal on blue), `mark` `#FFF04A` (short link) and `on-mark` `#0A0833` (text on yellow).

- Large areas are one flat colour. No gradients, no hairline boxes around sections.
- All text pairs pass AA; the lowest is `error` on `bg` at 5.7:1.
- Blue and purple are too close in brightness to tell apart on their own (1.2:1), so the click count is always written out next to the code ("No clicks yet", "3 clicks").

## Type
- **Archivo Variable**, using its width axis. What is short is set narrow (62%), what is long is set wide (125%): "Short links / that report back." The footer wordmark goes from 125% to 62% letter by letter.
- `display` utility for headings: weight 850, width 112%, tight tracking, line-height 1. Body is 400, 16–20px; nothing is under 15px.
- **JetBrains Mono Variable** only for URLs, short codes and code.

## Layout
- The site is a stack of rounded panels (radius 32, 24 on phones) with a 16px gap (8 on phones), at most 1440px wide. "How it works" and the last call to action sit straight on the page as a rest between panels.
- The app is one 960px column.
- **The Z** (`Route` in `link-kit.tsx`): both pills are `--h` tall and the diagonal is a stroke of the same width, so its round ends hide inside the pills at any size. On the 404 page it stops partway.
- Inputs and buttons are pills, at least 44px tall. On phones the app's "Options" button drops under the input, into the space the diagonal leaves.
- Focus is a 3px ring in `--focus`: ink on light surfaces, yellow on dark panels (`on-dark`).

## Motion
- The hero demo plays once, for about 4 seconds: a URL is typed, the button presses, the diagonal draws, the link arrives and counts three clicks. Then it rests. It sits over a real, empty form field and disappears on focus. Its space is reserved, so nothing below moves.
- Making a link in the app draws the same diagonal. New rows push the others down (`layout`); counts bump when they change; Copy widens into "Copied!".
- Sections never wait for scroll to appear.
- `prefers-reduced-motion` shows the finished demo and turns off the drawing and bumps.

## Engineering
- TypeScript is `strict` with `noUncheckedIndexedAccess`. API types mirror `backend/app/schemas.py`. `npm run build` runs `tsc --noEmit` before `vite build`.
