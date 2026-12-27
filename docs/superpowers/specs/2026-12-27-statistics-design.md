# Statistics for each link

Status: draft, waiting for approval. Part 3 of the [accounts plan](2026-12-23-accounts-design.md).
Items marked *(call)* were settled while writing this and can still be changed.

## Why

"42 clicks" doesn't say whether a link is still working for you. The owner should see when people clicked, which site
sent them and what they were using, without ZipLnk learning anything about a single visitor.

## What it does

- The details sheet gets a **Statistics** button. It opens a step inside the sheet, like Edit.
- That step shows the last 30 days: clicks per day, the top five sites people came from, and phone / tablet / computer.
- Only the owner sees it, also through the API: `GET /api/v1/links/{code}/stats`, 404 for anyone else.
- Existing clicks have no details. They stay in "All time"; the chart starts on release day.

## What is stored

One row per link, day, site and kind of device, with a count. A click adds one to a row; nothing is stored per click.

| Never stored | Stored |
|---|---|
| IP address, country, browser, full address of the previous page, time of day | day (UTC), site name such as `linkedin.com`, phone / tablet / computer, a count |

- **Link previews and bots are not counted**, in the statistics or the total. Pasting a link into a chat app makes the
  app open it, which counts as a click today. *(call)*
- **At most 100 sites per link per day**, the rest are counted as "Other", so nobody can fill the database by
  sending made-up site names. *(call)*
- Deleting a link, or an account, deletes its statistics too.
- The Privacy page changes in the same release.

## Constraints

- The redirect stays one short transaction, and a click is counted in the total and in the statistics together.
- One new table in the live database. The API's login gets delete rights on that table only.
- Chart in the "visited" purple, one colour, with a tooltip on hover, tap and focus and a table for screen readers.

## Approaches considered

| Way | Trade-off |
|---|---|
| **Daily totals** (chosen) | Small, fast, and no visitor data to protect. Can't answer questions nobody thought of yet |
| A row per click | Any question later, but a growing log of visits that the Privacy page would have to explain |
| An analytics service | No code, but sends every visitor to a third party |

**Not included:** countries (needs the visitor's IP address), choosing other date ranges, exporting, live updates.

## Testing

- API: day, site and device are recorded; bots aren't; the cap holds; only the owner reads; deleting removes the rows;
  many clicks at once lose nothing.
- Browser: the step on a desktop and a phone, light and dark, empty and full, by keyboard.
- Live: redirect time before and after.

Figma: https://www.figma.com/design/RWoGJVO8QnRVsqawHCNlan?node-id=52-216
