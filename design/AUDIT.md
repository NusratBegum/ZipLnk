# Design critique: ZipLnk v1

Figma: https://www.figma.com/design/RWoGJVO8QnRVsqawHCNlan · Stage: final polish (v1)

## Overall impression
The page has one clear job, shortening a link, and the layout puts it first. The input card is the focal point, and history sits below it without competing. The biggest risk was mobile touch targets, which is fixed.

## Usability
| Finding | Severity | Recommendation | Status |
|---|---|---|---|
| Copy Button and "Custom alias" were 36px tall on mobile, below the 44px touch minimum | 🟡 Moderate | 44px below 640px, 36px with a pointer | Fixed in Figma and code |
| The alias error used to be ambiguous about which field failed | 🟡 Moderate | 409 errors land on the alias field, which opens itself; URL errors land under the URL | Done (both designed and built) |
| A bare domain (`example.com`) would fail validation | 🟢 Minor | `https://` is prepended on submit | Done |
| No way to remove a link from history | 🟢 Minor | Add a remove action to Link Card (v2) | Open |
| Expiry exists in the API but has no UI | 🟢 Minor | Add an "Expires" option inside the disclosure (v2) | Open |

## Visual hierarchy
- **What draws the eye first:** the H1, then the input well and the black Shorten button. Correct: that is the task.
- **Reading flow:** heading → lede → input → button → result → history. One column at 880px, no side content competing.
- **Emphasis:** the accent appears only on the logo, the live-click dot and focus rings, so the "live" signal stays meaningful.

## Consistency
| Element | Issue | Status |
|---|---|---|
| Colour | All fills and strokes bound to `Color` variables (Light/Dark modes); audit found 0 hardcoded colours on screens | Pass |
| Typography | 13 text styles; audit found 0 unstyled text nodes on screens | Pass |
| Spacing | Mobile spacing in code (56/32/64px) differed from Figma (40/28/48px) | Fixed in code |
| Brand rule cards | Uneven heights | Fixed |
| Logo | Code still used the generic link icon | Replaced with the Z-arrow mark + SVG favicon |

## Accessibility
- **Colour contrast:** all text pairs ≥ 4.5:1 in both modes (lowest: placeholder `faint` on `field`, 4.7:1 light / 4.6:1 dark). Logo glyph is 3.5:1 on light (meets the 3:1 graphic minimum).
- **Touch targets:** ≥ 44px on mobile after the fix; button 52px.
- **Text readability:** body 16–17px at 150% line height; smallest text 13px for metadata only.
- **Screen readers:** one polite status region for "Copied" / "Link created"; badges are not individual live regions; icons are `aria-hidden`; the icon-only toggle has an `aria-label`.

## What works well
- One primary action, with the ink button keeping the accent rare.
- Dark mode is the same components with a different variable mode, not a separate design.
- Every state the user can hit has a designed screen: empty, success, invalid URL, alias conflict.

## Priority recommendations (v2)
1. **Remove link from history**: users can't undo a mistaken shorten.
2. **Expiry UI**: the backend supports it; expose it in the disclosure.
3. **Loading state screen**: the skeleton component exists, but no screen shows it in context yet.
