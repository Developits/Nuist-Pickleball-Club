# Guest homepage — failure and performance evidence (G14-08)

Recorded 2026-12-24 on branch `feat/public-home-evidence`.
Build revision: `f6dbbfe` (source-identical to `main` `7d7f31f` for `src/` and `public/`).
Build command: `npm run build` (Vite 8.4.2). Preview: `npm run preview`.
Browser: headless Chrome 159 via Playwright (`chromium`), reduced motion enabled.
Viewports: mobile 390x844, desktop 1280x800.
Network: local preview server (uncompressed transfer; cold cache per run, new browser context each run).

## Missing images (all `*.webp` requests aborted)

| Viewport | Gallery cards | Gallery fallback | Hero | Courts image | Horizontal overflow |
|---|---|---|---|---|---|
| 390x844 | 4 | 4/4 render SVG `CourtPlaceholder` fallback | Alt text shown; reserved box 356x237 | Alt text shown | 0 px |
| 1280x800 | 4 | 4/4 render SVG `CourtPlaceholder` fallback | Alt text shown; reserved box 503x335 | Alt text shown | 0 px |

Result: pass. Layout stays stable with no horizontal scroll. The hero and courts images rely on alt text only (no photo-specific SVG fallback); gallery cards use the `GalleryArt` failed state.

## API failure and recovery

Test: `/api/notices` or `/api/public/tournaments` delayed 400 ms then aborted; then re-enabled and the page reloaded. Synthetic responses contain one upcoming event and one pinned notice.

| Case | Unavailable message | Events section rendered | Events nav link visible | Overflow |
|---|---|---|---|---|
| `/api/notices` fails | Yes — "Club updates are unavailable right now. Please try again shortly." | Yes | Yes | 0 px |
| `/api/public/tournaments` fails | Yes | Yes | Yes | 0 px |
| Reload after restore | No | Yes — event and notice titles shown | Yes | 0 px |
| Quiet day (empty API responses) | n/a | No | No — hidden by `:not(:has(#events))` rule | n/a |

Result: pass. Failure keeps the Events anchor consistent with the rendered section, and recovery clears the error without a stale message.

## Transfer sizes vs ARCHITECTURE.md budgets

Build outputs at revision `f6dbbfe`:

| Asset | Raw | Gzip -9 | Budget | Result |
|---|---|---|---|---|
| JavaScript `index-C9c3HBBM.js` | 360,564 B | 98,507 B (96.2 KiB) | ≤150 KB | Pass |
| CSS `index-BmDNletx.css` | 38,003 B | 8,469 B (8.3 KiB) | ≤30 KB | Pass |
| HTML `index.html` | 853 B | 480 B | — | — |
| Font `barlow-condensed-latin-800-normal-*.woff2` | 22,464 B | already compressed | — | Local subset |
| Font fallback `.woff` | 18,724 B | — | — | Only if woff2 unsupported |

Image budgets (bytes on disk):

| Image | Size | Budget | Result |
|---|---|---|---|
| Hero mobile `npc-doubles-small.webp` | 29,342 B | ≤200 KB | Pass |
| Hero desktop `npc-doubles.webp` | 87,750 B | ≤350 KB | Pass |
| Gallery thumbnails `npc-*-small.webp` + `nuist-courts-720.webp` | 19,392–55,176 B each | ≤60 KB each | Pass |
| `wechat-group.png` | 31,655 B | — | — |
| `icon-192.png` / `favicon.png` | 21,128 B / 2,661 B | — | — |

Cold mobile initial transfer (390x844, median of 3 identical runs): **510,369 B** uncompressed (document 853 + CSS 38,003 + JS 360,564 + images 82,125 + font 22,464 + API 1,038 + favicons 5,322). Gzip-equivalent ≈ **218 KB**. Budget ≤600 KB: pass even before compression.

Desktop initial transfer (1280x800, median of 3 identical runs): 629,471 B uncompressed including four lazy gallery thumbnails loaded near the viewport; gzip-equivalent ≈ 337 KB.

Note: Google Fonts (`Inter`, `Space Grotesk`) are still requested via CSS `@import` from `fonts.googleapis.com`. That external stylesheet/font transfer was stubbed to 0 bytes in the measurement and is not included above; only Barlow Condensed is served locally. This is a known deviation from the "serve local font subsets" guidance — flag for Nahidul if offline/local fonts are required.

## Limits of this record

- Local preview serves assets uncompressed; gzip figures are computed with `gzip -9`. Production CDN brotli/gzip should be equal or smaller.
- No network throttling was applied; this is a transfer-size measurement, not a Lighthouse lab run.
- LCP / INP / CLS and Lighthouse performance/accessibility scores were not measured in this task. Field INP cannot be established from a lab run.
- Long-name, offline-recovery, keyboard-only and reduced-motion checks: reduced motion used for all captures here; keyboard checks for the gallery viewer are in the earlier PR #42 verification. Long-name and full offline recovery remain for the integrated run.
