# NPC 2.0 — Mobile-first design system

**Approved direction, 2026-12-23.** This is a specification. The [task board](TASKS.md) tracks delivery. The original audit and decisions remain below for context.

## Course release

Design for a student holding a phone at an outdoor court. The public site invites students to join through authentic photography. The signed-in app prioritizes one-handed actions, legible scores and useful personal information. The Round 5 direction below supersedes the historical proposal.

### Concept review before implementation

Rakib compared the same content at 390px and 1280px for each concept, including logo, sign-in path, first screen and gallery preview, against readability over bright photographs, thumb reach, visual distinctiveness and loading cost. Mockups: `docs/wireframes/concepts/{a,b,c}-{390,1280}.png`.

| Concept | Composition | What to evaluate |
|---|---|---|
| A · Premium Athletic | Full-width action shot, oversized condensed type, one lime action | Does the crop preserve the paddle, ball and headline? |
| B · Community | Group portrait, welcoming copy, swipeable photo strip | Can a new student see who plays and how to join? |
| C · Hybrid Digital Court | Action photo framed by court lines, perforated ball motif, candid gallery | Does the court geometry guide attention without covering the photo? |

### Concept comparison record (2026-12-24)

Scored 1–5 against the four criteria (5 = best). Comparison completed after the first implementation shipped; it confirms the already-shipped C direction and changes no code.

| Criterion | A · Premium Athletic | B · Community | C · Hybrid Digital Court |
|---|---|---|---|
| Readability over bright photographs | 3 — white headline needs a heavy gradient over the action shot | 5 — dark text on ivory; group portrait is the only busy area | 4 — white headline on solid court-deep; action photo sits in its own frame |
| Thumb reach | 4 — single CTA low in the first screen | 4 — CTA below portrait, within one-hand scroll | 5 — both CTAs directly under the framed photo |
| Visual distinctiveness | 5 — full-bleed photo with oversized condensed type | 2 — conventional light hero and card strip | 4 — court line and perforated ball motif frame the photo |
| Loading cost | 3 — full-bleed hero needs the large image immediately | 2 — portrait plus three strip thumbnails compete for first screen | 4 — one hero image (87.7 KB / 29.3 KB small) plus lazy thumbnails (19–55 KB each) |

**Chosen composition:** C, combining A's typography with B's community photography — as preferred before review, now confirmed by the side-by-side comparison. No motion or imagery is required to understand the page.

### Identity

Develop an NPC monogram with court geometry and a perforated ball in negative space. Check existing official branding before replacing the current mark. Test a one-color version at 16px, a compact symbol with NPC on phones and the full NUIST Pickleball Club wordmark on desktop. Reserve a secondary athletic emblem for merchandise.

| Role | Palette | Application |
|---|---|---|
| Foundation | Midnight Court `#071F19`, Court Green `#0B4938` | Hero overlay, navigation, primary controls |
| Action | Active Green `#14785B`, Electric Lime `#C6F44D` | Hover and selected states; dark text on lime |
| Surfaces | Warm Ivory `#F8F8F3`, Soft Mint `#E4F5E9`, Graphite `#17221E` | Backgrounds, quiet highlights and body copy |
| Accents | Athletic Orange `#FF7849`, Sky Blue `#46B9F2`, Coral Red `#D83A48` | Highlights, event cues, destructive states; verify contrast for each pairing |

Aim for 60% neutral surfaces, 25% green, 10% lime and 5% contextual accents. Never rely on hue alone.

### Public homepage sequence

1. **Header:** Symbol and NPC on mobile, Join NPC within reach and a labelled menu containing Sign in. Desktop adds Community, Events, Gallery and Courts. Change from a photo overlay to solid green on scroll. Keep focus visible over both.
2. **Hero:** About 80–90% of the small viewport height, expandable for zoomed text. Eyebrow “NUIST PICKLEBALL CLUB”, headline “YOUR CAMPUS. YOUR COURT.”, supporting line “Find your next match and meet the NUIST pickleball community.” Primary Join NPC and secondary Sign in. Use up to three manually selected photos: action, community, tournament. No autoplay. Hide arrows and counter for one image.
3. **Club facts:** Use verified aggregates only. Fall back to five ranking categories, two seasons and singles/doubles if counts are unavailable.
4. **What's happening:** Highlight one authorized event teaser or pinned announcement. Invite sign-in for private details. Omit the section on quiet days.
5. **Gallery:** One lead photo and four supporting crops on wide screens. On phones, show a swipeable strip with a glimpse of the next photo. Offer a full-screen viewer with caption, position, previous, next, close and Escape. Restore focus on close. Preserve browser zoom. Make captions available without hover.
6. **Courts:** Use a real location photo, confirmed directions and “Public courts · First come, first served.” Show no reservation control. Omit unconfirmed details.
7. **How it works:** Join, Challenge, Compete. Connect the steps with a dotted ball path. End on a group photo with “SEE YOU ON THE COURT.” and one Join NPC action.

### Motion and controls

| Interaction | Behavior |
|---|---|
| First visit | Draw the monogram and settle the ball once per session in 500–700ms. Never delay interaction. |
| Hero | Fine pointers gently influence the decorative ball and primary button artwork within fixed bounds. Keep the native pointer and hit areas stationary. Touch gets a brief bounce on decorative taps only. |
| Scrolling | A thin court line and ball indicate page progress. Reveal sections once in 300–450ms. Counters settle immediately for reduced motion. |
| Photos | Hover zoom up to 3% in a clipped frame, with equivalent keyboard focus and tap access. |
| Application | Press 80–120ms, hover 150–200ms, tabs 180–220ms, sheets 220–280ms, score feedback 180–250ms. Show actual scores immediately. |

Use individually imported SVG icons for familiar secondary actions such as search, filters, notifications, settings, edit, share, back and close. Give each an accessible name and a desktop tooltip where helpful. Keep visible text for Join, Accept, Decline, Start match, Submit score, Save and destructive confirmations. Use 20–24px icons inside 44px or larger targets.

### Player home states

| Situation | Show first | Avoid |
|---|---|---|
| Refereeing live | Teams, current score, sync status and Resume scoring | A second card for the same match |
| Invitation waiting | Inviter, opponents, category, Accept and Decline | Duplicating the notification feed |
| First visit | First-match guidance and New challenge | Empty charts, zero ranks or unavailable actions |
| Returning player | New challenge, category selector, rating, rank, win rate and up to five recent results | Combining different categories into one rating |
| Supervisor | Same player experience plus Manage and urgent items | Administrative forms on Home |

Show trends only when trustworthy ordered history exists. Provide a text equivalent for charts. Follow with the next relevant event and a relevant announcement if present. Keep complete statistics in Me. Do not show Find a Game until the feature works.

### Visual rules

| Element | Specification |
|---|---|
| Palette | Use the Round 5 identity above. Reserve red for destructive actions and errors. |
| Type | Self-host Barlow Condensed ExtraBold for athletic headlines and Inter for interface text. Use system fallbacks, including Chinese. Body and inputs 16px/24px, secondary labels 14px/20px, compact navigation 12px/16px, heading 24px/30px. Use tabular score digits. |
| Layout | 4px spacing unit, 8px between controls, 16px phone gutters, 24px section gaps, 16px card corners. Group related rows and remove empty wrappers. |
| Interaction | Minimum 44×44px controls. Preserve 96px referee targets. Visible keyboard focus, logical tab order, labelled icons, no hover-only actions. |
| Feedback | 150–200ms transitions, respect reduced motion. Use text plus icons for status. Minimum 4.5:1 normal text contrast, 3:1 large text and controls. |

### Adaptive navigation

- **320–767px:** Single column. Compact header with notifications and supervisor-only Manage. Put sign-out inside Me. Fixed five-tab bar: Home, Play, Events, Rank, Me. Reserve safe-area and keyboard clearance. Another player's profile retains its originating tab.
- **768–1023px:** Allow two columns where both remain readable. Keep essential actions reachable in portrait.
- **1024px and above:** Top navigation with personal profile, invitations badge and Manage. Limit content width to 1280px. Use main and secondary columns, filterable tables and a detail panel. Preserve all phone actions.
- Preserve browser Back, selected filters, scroll positions and authorized deep links. Full-screen scoring hides navigation. On exit, explain pending sync and prevent accidental loss.

### Screen and wireframe brief

| Screen | First view and primary action | Next destination |
|---|---|---|
| Guest | Club identity, Join / Sign in, real notices and tournament teasers | Register or sign in |
| Registration | Visible labels, student ID guidance, field errors and submit state | Sign in |
| Login | Student ID, password, show password, clear recovery from errors | Home or authorized requested screen |
| Home | Resume scoring, respond to invitations, New challenge, selected category stats, upcoming events, recent results, notices | Play, scoring or event detail |
| Play | Active / Completed, distinct team names, match reference, role and status. Show Edit/Delete only when permitted | Challenge detail or creation wizard |
| Events | Search, status filters, registration dates, venue, pagination | Details, registration, draw or live scores |
| Rank | Season and category controls, ranking rows and personal position | Member profile |
| Me | Personal category ratings, history, trophies and account actions | Match detail or sign out |
| Manage | Overview, players, tournaments, notices, matches, referees, seasons and audit log | Role-checked list, detail or edit form |
| Scoring | Both teams, score, server, side, Undo and sync state | Confirm result, then return to match |

```text
Phone Home                       Desktop Home
NPC             Manage   Bell    NPC   Play   Events   Rank   Manage   Bell   Me
Resume scoring · Match #…        Resume scoring / Invitations    Season & category
Invitations · Accept / Decline   New challenge                   Upcoming events
New challenge                    Recent results                  Club notices
Season · category · rank
Home   Play   Events   Rank   Me
```

Hide empty dashboard sections. When no action is pending, lead with New challenge. Distinguish similar games by participants and match reference. Show complete names in detail. Replace generic “Open” with “Resume scoring”, “Review invitation” or “View match”.

### Shared states and acceptance

Keep entered values after errors. Label each field and associate its error. During requests, show progress and prevent duplicate submits. Offer Retry on network failure. Show a useful next step for empty lists. Confirm deletion with the item name and consequences. Restore focus after dismissing dialogs. Announce score and sync changes without stealing focus. Never claim unsynced scores survive a reload until persistence is tested.

Verify at 320, 375, 390, 768, 1280 and 1440 CSS pixels, with long names, keyboard-only navigation, zoom, slow requests and failed saves. No page-level horizontal overflow, covered buttons or clipped labels. Capture phone and desktop evidence. Create separate annotated wireframes with navigation arrows for D-2.

### After submission

Add light/dark/system themes and English/Simplified Chinese layouts. Test contrast and text expansion in each. Add Find a Game under Play, friends and invitations under Me, profile uploads and rating charts with text summaries. Show community court reports with age and automatic expiry to Unknown after 15 minutes. No reservations. Add court information to Manage. Show persistent queued, synced and conflict states only after the offline safeguards in [ARCHITECTURE.md](ARCHITECTURE.md) ship.

---

# Historical UI/UX redesign proposal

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
