# DESIGN — UI/UX Redesign Proposal

**Status:** Implemented 2026-12-11 on branch `feat/epic10-ui-redesign` (Epic 10, TASKS.md T-1001–T-1005): PRD gating amendment, notices/search/teaser backends, brand tokens + logo, bottom-tab shell, public home, logged-in restyle, and QA screenshots (`docs/design/redesign/`). Local Lighthouse after redesign: Accessibility 100, SEO 100, Best Practices 96 (sole deduction is the pre-existing guest `/api/me` 401 console probe, unchanged by the redesign). Remaining owner inputs: real court facts/photos for the About/Gallery placeholders.
**Evidence:** Playwright MCP Pixel 5 audit screenshots (local dev server, `docs/design/audit/`), the owner's Honor 90 Pro screen recording (T-902), and the production Lighthouse audit (Accessibility 100, Best Practices 100, SEO 100).

Screenshots referenced below: [`player-home-top.png`](docs/design/audit/player-home-top.png) · [`player-home-bottom.png`](docs/design/audit/player-home-bottom.png) · [`challenges.png`](docs/design/audit/challenges.png) · [`tournaments.png`](docs/design/audit/tournaments.png) · [`leaderboard.png`](docs/design/audit/leaderboard.png)

---

## 1. Audit — what the current design gets wrong (ranked)

1. **Header eats the phone screen.** At 393px the logged-in header is three rows (brand / Tournaments-Leaderboard-Challenges / Notifications-Sign out) — roughly 18% of viewport height before any content, and every page pays it. The guest header is two rows. There is no active-state indication, and nav items are undifferentiated text buttons. (Before the T-902 fix it also overflowed/clipped; now it wraps, but height is the problem.)
2. **No brand identity.** Text-only wordmark, no logo/icon anywhere (favicon is a plain yellow circle), monochrome slate-on-white everywhere. The site reads as a functional form, not a sports club — the "white canvas" problem.
3. **Public home is three empty states.** Tournaments, leaderboard highlights, and recent results are all empty boxes for any new visitor, so the public face of the club currently says "nothing here yet" three times. A prospective member learns nothing about the courts, the club, or past events.
4. **No visual hierarchy.** Every button is the same black pill; primary vs secondary vs destructive are distinguished by border only. Status is text in grey pills. Section headings, card titles, and body copy differ by size only.
5. **Forms are functional but raw.** Student-ID-by-typing everywhere (create challenge, register partner, roster) with no player search — acceptable for V1 mechanics, painful courtside. (A player-search endpoint is out of scope here but noted in §6.)
6. **What works — keep it:** 44px+ targets everywhere, 96px referee rally buttons, labelled inputs, focus-visible outlines, aria-live scoreboards, Lighthouse 100s. The redesign must not regress any of these.

## 2. Proposed brand direction

### Logo
- **Mark:** a pickleball on a paddle — simple geometric SVG: circle with the ball's perforation dots + a paddle outline/handle, one-color (court green) with a lime ball accent. Works at 16px favicon and as an app-icon.
- **Lockup:** mark + "NUIST Pickleball Club" wordmark (two weights: NUIST bold / Pickleball Club regular), replacing today's plain text brand button. Favicon + PWA manifest icon become the mark.

### Color palette (proposed tokens, Tailwind v4 `@theme`)
| Token | Value | Use |
|---|---|---|
| `court` (deep green) | `#0B3D2E` | Header band, hero, primary buttons, footer |
| `lime` (ball accent) | `#C8F169` | Accents, active states, highlights — **dark text on lime only** (never white on lime) |
| `ink` | `#101828` | Headings/body text on light surfaces |
| `paper` | `#F7F8F3` | Page background (warm off-white, not stark white) |
| `surface` | `#FFFFFF` | Cards |
| `amber` | `#B54708` on `#FFFAEB` | Warnings / pending acceptance |
| `danger` | `#B42318` on `#FEF3F2` | Destructive / void |
| `success` | `#027A48` on `#ECFDF3` | Completed / won states |

Contrast rules: white on `court` ≈ 11:1 ✓; ink on `lime` ≈ 12:1 ✓; lime is decoration/active-indicator only, never body text. Status is never color-alone (always icon/label too).

### Typography
- Display: **Space Grotesk** (sporty, technical) for hero/headings/wordmark
- Body: **Inter** for UI text and tabular numbers (`tabular-nums` for scores/ratings)
- Loaded via Google Fonts with CSP updated (`font-src`/`style-src` allowlists), or self-hosted if we prefer no third-party requests — decision in §7 is not required; implementation detail.

### Shape language
- Radius: cards `rounded-2xl`, pills for actions, `rounded-full` chips
- Elevation: soft shadows on cards over `paper`; hero/footer in flat `court`
- Motion: subtle only; `prefers-reduced-motion` guard already exists and stays

## 3. Navigation redesign (the navbar fix)

**Mobile (logged in) — bottom tab bar** (app-like, one-thumb, always visible):
Home · Challenges (badge: pending accepts) · Tournaments · Leaderboard · Profile/Home. Notifications move to a bell icon in the top bar with the unread badge. Referee scoring keeps its full-screen takeover layout (tab bar hidden there is fine since scoring is inside the tournament page).
**Mobile (guest):** single-row header — logo left, **Sign in** (ghost) + **Join** (lime-on-court primary) right. No menu needed: the guest page is one scroll.
**Desktop:** single-row header: logo | Tournaments · Leaderboard · Challenges · (Supervisor) | bell · avatar-menu/Sign out. Active item underlined/highlighted.
This removes the 2–3 row wrapped header entirely at phone width.

## 4. Public home page redesign (guest)

Top-to-bottom structure (all real content, no fabricated stats):
1. **Hero band** (`court` green gradient, big display type): "Pickleball at NUIST" + one-line promise (play daily matches, climb season rankings, play tournaments) + CTAs *Create account* (lime) / *Sign in* (outline). Stat chips from real system facts: "3 tournament courts · 5 ranking categories · Fall + Spring seasons".
2. **Notices & next tournament strip**: pinned supervisor notices (new, §6) + the next registration-open/published tournament as a spotlight card. If gating is chosen (§7 Q1), the card shows title/dates with "Sign in to view details & register".
3. **About our courts**: court count/surfaces, when play happens, equipment, how to join — **content owner must supply** (placeholders in the build, marked `TBD` in §6).
4. **Previous tournaments**: auto-built cards from completed tournaments (title, date, champions per category from the trophies data) — real data, no CMS needed for V1. Photo slots per card once owner photos exist.
5. **Gallery**: photo grid (owner-supplied photos; gradient placeholders with captions until then — no stock photos pretending to be our courts).
6. **How it works**: the existing 3 steps, restyled with numbered lime badges.
7. **Rich footer**: logo, season dates, quick links (login-gated ones route to sign-in), copyright line.

Removed from the guest home: leaderboard highlights and recent-results sections (per owner's direction; confirm in §7).

## 5. Logged-in app redesign (key screens)

- **Player home:** same information order (acceptance → up-next → rankings → recent) with color-coded section accents: amber left-border for needs-acceptance, lime "LIVE" pulse for started matches, rank cards with medal colors for #1–#3, tabular numerals.
- **Challenges:** status chips become colored+labelled (pending=amber, accepted=blue, started=lime/live, completed=green, declined/expired=grey, voided=red). Create form gets a visual team-picker structure (Team 1 vs Team 2 panels) even while entry remains by student ID.
- **Referee scoring:** Team 1 button in `court` green, Team 2 in white with ink border (instead of black/outline), scoreboard on a dark `court` band with lime serving indicator — improves at-a-glance score reading in sun/outdoors while keeping 96px targets and aria-live.
- **Tournament detail/live:** dark scoreboard band for live fixtures, court chips, progress ("Game 2 · 7–5"), final-bracket styling.
- **Supervisor:** same sections, clearer danger styling for void/remove, audit log included.

## 6. Backend/content dependencies (new work the design implies)

| Piece | Why | Suggested task |
|---|---|---|
| **Notices** (title, body, pinned, dates) | Public-home announcements + tournament announcements beyond tournaments themselves | New table + supervisor CRUD + public list endpoint |
| **Public gating** (if chosen in §7) | Hide/gate leaderboard + tournament details for guests | PRD decision-log update first (changes the T-401/T-502 public decisions), then API auth changes + UI redirects |
| **Player search by name/student-ID** | Challenge creation and rosters currently require typing exact student IDs | Small public/authenticated search endpoint (active users, name/id substring) |
| **Photos** (court/gallery/article images) | Gallery + past-tournament cards | Owner supplies files; static assets under `public/` for V1 (no upload pipeline) |
| **Fonts** | Display typography | Google Fonts (CSP allowlist) or self-host woff2 in `public/` |

## 7. Open questions for the owner (decide before implementation)

1. **Gating:** Should guests lose Tournaments/Leaderboard entirely (login required, including API), keep public tournament announcements but gate leaderboards, or only hide nav links while pages stay public by URL? *(Note: today PRD §11 says public without login — changing it needs a decision-log entry.)*
2. **Colors:** Approve Court Green + Lime (recommended, §2), or prefer Navy+Orange / Violet / evolved Slate+Teal?
3. **Logo:** Pickleball-mark + wordmark (recommended), typographic wordmark only, or shield/crest style?
4. **Mobile navigation:** Bottom tab bar for logged-in users (recommended), hamburger menu, or compact top nav only?
5. **Public content:** Auto past-tournament cards + supervisor Notices + owner photos for gallery/courts (recommended) — and can you supply real court facts + a few photos? What are the courts (indoor/outdoor, location, hours, equipment)?

## 8. Proposed implementation phases (after decisions)

1. **D-1 Foundations:** `@theme` tokens, logo SVG + favicon/manifest, fonts, focus/contrast audit pass.
2. **D-2 Shell:** new header (mobile single-row guest / desktop row), bottom tab bar (logged in), routing/guards per Q1.
3. **D-3 Public home:** hero, notices strip, about-courts, past tournaments, gallery, how-it-works, footer.
4. **D-4 App surfaces:** player home, challenges, leaderboard, profile, tournament detail/live scoreboard, referee scoring colors, supervisor panels.
5. **D-5 Backend prerequisites:** notices backend, player search, gating changes (if chosen) — sequenced before the UI that consumes them.
6. **D-6 QA:** Playwright Pixel 5 screenshot pass on every redesigned view (same method as this audit), Lighthouse re-audit (must stay 100/100/100), owner Honor re-check.

## 9. Decision log

Owner decisions, 2026-12-11 (Q&A after the audit):

1. **Public access → Login-only.** Guests see the public home (About/Notices/Gallery + tournament *teasers*); Leaderboard, full tournament details/live scores, profiles, and recent results require an account — in both UI navigation **and** the APIs. This supersedes the PRD §11 "public without login" decision for those surfaces, so implementation starts with a PRD §11 amendment (docs before code). Guests get a teaser-only endpoint (title/dates/status/categories, no entries, fixtures, or scores).
2. **Colors → Court Green + Lime** (§2 palette as proposed).
3. **Logo → Ball + Paddle mark** with wordmark lockup (§2); also favicon/PWA icon.
4. **Mobile navigation → Bottom tab bar** for logged-in users, compact single-row guest header (§3).
5. **Public content → Auto + Notices + Photos:** past-tournament cards auto-built from completed tournaments, a new supervisor Notices feature, and a gallery/court section from owner-supplied facts and photos (placeholders until supplied — see §6 content list).

Consequences for implementation order: PRD amendment → gating + teaser endpoint → Notices backend → design-token/logo foundations → shell/navigation → public home → logged-in restyle → QA re-audit (Lighthouse must stay 100/100/100).
