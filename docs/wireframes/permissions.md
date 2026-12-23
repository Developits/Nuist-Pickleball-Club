# Guest homepage — photo permissions and metadata record (G14-07)

Recorded 2026-12-24 on branch `feat/public-home-evidence` (base revision `7d7f31f`).
Requesting member: Rakib (public homepage, gallery, guest motion, responsive navigation).

## Publishing permissions

| Published image | Used in | Permission | Crops | Captions | Source / date |
|---|---|---|---|---|---|
| `npc-doubles.webp` / `npc-doubles-small.webp` | Hero, gallery ("Side by side") | Confirmed authorized | Confirmed | Confirmed | Rakib confirmation, 2026-12-24 |
| `npc-high-five.webp` / `-small` | Gallery ("Courtside high fives") | Confirmed authorized | Confirmed | Confirmed | Rakib confirmation, 2026-12-24 |
| `npc-volley.webp` / `-small` | Gallery ("At the net") | Confirmed authorized | Confirmed | Confirmed | Rakib confirmation, 2026-12-24 |
| `npc-briefing.webp` / `-small` | Gallery ("Before the serve") | Confirmed authorized | Confirmed | Confirmed | Rakib confirmation, 2026-12-24 |
| `nuist-courts.webp` / `nuist-courts-720.webp` | Gallery ("Campus from above"), Courts section | Confirmed authorized | Confirmed | Confirmed | Rakib confirmation, 2026-12-24 |
| `npc-return.webp` / `-small` | Gallery ("The return") | Confirmed authorized | Confirmed | Confirmed | Rakib confirmation, 2026-12-24 |
| `npc-team.webp` / `-small` | Gallery ("Together in Nanjing") | Confirmed authorized | Confirmed | Confirmed | Rakib confirmation, 2026-12-24 |
| `npc-chase.webp` / `-small` | Gallery ("Chasing the ball") | Confirmed authorized | Confirmed | Confirmed | Rakib confirmation, 2026-12-24 |
| `npc-outdoor.webp` / `-small` | Gallery ("In the sunshine") | Confirmed authorized | Confirmed | Confirmed | Rakib confirmation, 2026-12-24 |
| `npc-ready.webp` / `-small` | Gallery ("Ready position") | Confirmed authorized | Confirmed | Confirmed | Rakib confirmation, 2026-12-24 |
| `wechat-group.png` | Community section (club WeChat invite QR) | **Unconfirmed** — not covered by the photo confirmation | n/a | Text checked in component | Open: confirm with club supervisor / Nahidul |

The confirmation question asked whether the club photos published on the guest homepage (hero, gallery, courts) were confirmed as authorized for publication, including crops and captions. The answer was yes, recorded against Rakib on 2026-12-24. The WeChat QR image was not part of that question and stays unconfirmed until its owner confirms. No placeholders are used for the confirmed photos.

## Logo restrictions

- Decision (Nahidul, recorded 2026-12-24): keep the current logo in `src/components/Logo.tsx`; no replacement mark.
- No separate written brand-restriction document was found in the repository. The existing mark is retained unchanged.

## Location / EXIF metadata check

Method: Python scan of container chunks — WebP RIFF chunks checked for `EXIF`, `XMP `, `ICCP`; PNG chunks checked for `eXIf`, `tEXt`, `iTXt`, `zTXt`, `tIME`. Files in `public/` and the repository captures.

- 22 WebP files (`public/npc-*.webp`, `public/nuist-courts*.webp`): only `VP8` chunks present; **no EXIF, XMP or ICCP chunks**.
- PNG files (`public/wechat-group.png`, `public/favicon.png`, `public/icon-192.png`, `public/icon-512.png`): only `IHDR`/`IDAT`/`IEND`; **no text or EXIF chunks**.
- Evidence captures (`docs/design/redesign/*.png`, `docs/wireframes/concepts/*.png`) were rendered by headless Chrome on a local dev server and contain no camera/location metadata.

## Concept comparison mockups

Six views captured from `/tmp/opencode/concepts.html` (throwaway) at 390x844 and 1280x800: `docs/wireframes/concepts/{a,b,c}-{390,1280}.png`. They use the confirmed club photos for illustration. The score table and chosen composition live in `DESIGN.md` (Concept review section).
