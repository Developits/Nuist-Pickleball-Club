# G14-09 Player Dashboard and Profile Evidence

**Date:** 24 December 2026  
**Scope:** Player Home (`src/components/PlayerHome.tsx`) and player profile (`src/components/Profile.tsx`)  
**Application revision:** `97d80125da393b02600410b16fb169981131d12f` (clean detached worktree at task start)  
**Pagination follow-up revision:** `219bd22`

**SRS reference:** `docs/course/srs.html`, requirements `FR-PH-01`–`FR-PH-06` and `FR-PROF-01`–`FR-PROF-02`

All browser data below is synthetic. Demo accounts come from
`scripts/seed-demo.ts`; additional accounts `202600000109` and
`202600000110` were registered against local D1 through the local API.
No real student records, production sessions, secrets, or private
credentials are included in this record or its screenshots.

## Verification summary

At `97d8012`, `npm run check` passed 219 tests, including 6 Profile SSR
tests. The combined focused run passed 23 tests. The table below records
the pagination follow-up at `219bd22`.

| Check | Command | Result |
|---|---|---|
| Lint, typecheck, full test suite and build | `npm run check` | Passed: lint, typecheck, 221 tests passed, 0 failed, build passed |
| Player model tests | `node --test src/lib/playerDashboard.test.ts` | 8 passed, 0 failed |
| Player Home SSR tests | `node --test tests/playerDashboard.test.ts` | 9 passed, 0 failed |
| Profile SSR tests | `node --test tests/playerProfile.test.ts` | 11 passed, 0 failed |
| Combined focused tests | `node --test src/lib/playerDashboard.test.ts tests/playerDashboard.test.ts tests/playerProfile.test.ts` | 28 passed, 0 failed |
| Match history pagination | `node --test tests/publicViews.test.ts tests/uiApi.test.ts tests/playerProfile.test.ts` | 25 passed, 0 failed |

Environment: Node `v26.13.1`, npm `11.20.0`, local Cloudflare D1 through
Wrangler Pages dev at `http://localhost:8788`, Playwright Chromium
through the OpenCode browser tool. The local `.dev.vars` secret was used
from the existing local setup and was not copied into the repository or
this evidence.

## Synthetic state setup

| State | Local setup | Evidence | Observed result |
|---|---|---|---|
| New member with long name | Synthetic account `202600000109`, name `Avery Very Long Synthetic Display Name For Player Dashboard Evidence`, no ratings and no matches | `new-member-long-name-phone.png` | Heading wraps fully; `New challenge` leads; `Start with your first match` guidance appears; no empty charts, zero ranks, recent list, or `None.` placeholders |
| Invited player | Ben Carter (`202600000102`); pending challenge `#7` created by Chen Wei (`202600000103`) with referee David Kim (`202600000104`) not yet accepted | `invited-phone.png` | One priority card: `REVIEW INVITATION`, `Men's Singles · Chen Wei vs Ben Carter`, `Challenge #7 · Invited by Chen Wei`, `Accept`, `Decline`; no competing priority card |
| Active referee | Grace Liu (`202600000203`); challenge `#8` David Kim vs Chen Wei, all accepted, Grace accepted and started the match | `active-referee-phone.png`, `active-referee-desktop.png` | `Resume scoring` is the single priority action for started match `#8`; no duplicate `LIVE` spectator row for the same match; returning stats remain visible |
| Returning player | Alex Morgan (`202600000101`); seeded Men's Singles rating plus 5 completed Men's Singles matches and 1 completed Mixed Doubles match created through local API | `returning-phone.png`, `returning-desktop.png` | `New challenge` leads when no action waits; Men's Singles shows `Rank #1`, rating `1614`, `17` matches, `12–5` W–L, `71%` win rate; five recent completed results appear in newest-first order |
| Provisional category | Same Alex account; select `Mixed Doubles` | `returning-mixed-provisional-phone.png` | `Provisional · 1 of 5 matches`; rating `1516`, `1` match, `1–0`, `100%`; no numeric rank; Men's Singles stats are not mixed in |
| Empty season | Synthetic account `202600000110`; one completed match `#8` against Ben Carter, then local D1 deleted only that user's current `ratings` rows to simulate an empty current season while history remains | `empty-season-phone.png` | `No rated categories in this season yet.` plus `Recent results` with Match `#8`; distinct from the brand-new member guidance |
| Profile detail | Alex Morgan profile opened from the `Me` tab | `profile-phone.png`, `profile-desktop.png` | Current-season category cards with complete stats; Mixed Doubles provisional progress; match history with `Match #6 · Dec 24, 2026`, full participants, score, Won/Lost; `No trophies yet.` shown explicitly |
| Unavailable sections | Playwright route interception returned HTTP 500 for `/api/challenges**` and `/api/tournaments` only while `/api/players/2/profile` still returned successfully | `unavailable-data-phone.png` | Independent alerts and `Retry` controls for matches and events; Men's Singles statistics still rendered; no fabricated empty state |

The unavailable-data screenshot intentionally generated three browser
console errors for the synthetic 500 responses; no errors were treated
as application evidence beyond the visible error and retry states.

## Responsive, focus, and motion checks

Playwright viewport checks used `document.documentElement.scrollWidth`
against `window.innerWidth`.

- Active-referee Player Home: no horizontal overflow at requested widths
  `320`, `375`, `390`, `768`, `1280`, and `1440` CSS pixels. The `768`
  request reported an inner width of `782`; `scrollWidth` matched inner
  width for every run.
- New-member Player Home with the long synthetic display name: no
  horizontal overflow at all six requested widths; the full name
  remained in the document heading.
- Profile detail: no horizontal overflow at all six requested widths.
- Keyboard check on Player Home at `390×844`: eight successive `Tab`
  stops reached the club button (`48×48`), Notifications (`44×44`), Sign
  out (`46×44`), and the five mobile tabs (`78×60` each). Each focused
  control had a visible `solid 2.4px` outline and met the 44px minimum.
- `prefers-reduced-motion: reduce` was emulated in Playwright; the Home
  surfaces rendered with all content present and no horizontal overflow.

## Screenshot files

All images are in `docs/course/evidence/player/`:

- `new-member-long-name-phone.png` — 390×844 CSS viewport, new member.
- `invited-phone.png` — 390×844 CSS viewport, pending invitation.
- `active-referee-phone.png` — 390×844 CSS viewport, started match as referee.
- `active-referee-desktop.png` — 1280×900 CSS viewport, started match as referee.
- `returning-phone.png` — 390×844 CSS viewport, returning player selected category and recent form.
- `returning-desktop.png` — 1280 wide full-page capture, returning player.
- `returning-mixed-provisional-phone.png` — 390×844 CSS viewport, provisional category.
- `empty-season-phone.png` — 390×844 CSS viewport, empty season with history.
- `profile-phone.png` — 390×844 CSS viewport, player profile top.
- `profile-desktop.png` — 1280 wide full-page capture, player profile.
- `unavailable-data-phone.png` — 390×844 CSS viewport, independent error/retry states with stats still loaded.

## SRS traceability

| SRS requirement | Implementation and automated check | Manual browser evidence |
|---|---|---|
| `FR-PH-01` priority actions | `derivePlayerTasks` in `src/lib/playerDashboard.ts`; `PlayerHomeView` priority card; `src/lib/playerDashboard.test.ts`, `tests/playerDashboard.test.ts` | `invited-phone.png`, `active-referee-phone.png`, `active-referee-desktop.png`, `returning-phone.png` |
| `FR-PH-02` selected-category stats | `selectCategoryStats`; category selector and stats card in `PlayerHome.tsx`; model and SSR tests | `returning-phone.png`, `returning-mixed-provisional-phone.png` |
| `FR-PH-03` recent form and full profile history | `selectRecentResults`; paginated history (`GET /api/players/:id/profile?offset=`) and `Load more` in `Profile.tsx`; `mergeProfileMatchPage`; model, public profile, client API, Player Home, and Profile tests | `returning-phone.png`, `returning-desktop.png`, `profile-phone.png`, `profile-desktop.png` |
| `FR-PH-04` new member and empty season | First-match guidance and empty-season state in `PlayerHome.tsx`; SSR tests | `new-member-long-name-phone.png`, `empty-season-phone.png` |
| `FR-PH-05` upcoming relevant event | `selectUpcomingEvent` using Asia/Shanghai and category eligibility; event card in `PlayerHome.tsx`; model and SSR tests | Local demo fixture had no upcoming tournament, so the section correctly stayed hidden; event-present and event-absent rendering are covered by `src/lib/playerDashboard.test.ts` and `tests/playerDashboard.test.ts` |
| `FR-PH-06` independent loading/error states and accessible layout | Independent request state in `PlayerHome.tsx`; retry states in `PlayerHome.tsx` and `Profile.tsx`; overflow and keyboard checks above | `unavailable-data-phone.png`; viewport/focus results in this record |
| `FR-PROF-01`–`FR-PROF-02` profile detail | `ProfileView` and `PlayerProfileView` in `src/components/Profile.tsx`; `tests/playerProfile.test.ts` | `profile-phone.png`, `profile-desktop.png` |

## Match history pagination (G14-09 follow-up)

`GET /api/players/:id/profile?offset=50` returns 50 completed/voided
matches per page. `profile.matchPagination` reports `offset`, `limit`,
`total`, `hasMore`, and `nextOffset`. Invalid offsets return
`400 validation_error`. Profile shows `Showing X of Y matches` and a
`Load more` button; loaded pages dedupe by `match_id`, keep existing rows
on failure, and expose a `Retry` alert.

Verification at `219bd22`:

- `tests/publicViews.test.ts`: 55-match dataset returns newest 50, then
  oldest 5 at `offset=50`; past-end offset returns empty; invalid offsets
  return 400.
- `tests/uiApi.test.ts`: default and `?offset=50` client URLs.
- `tests/playerProfile.test.ts`: merge/dedupe, `Load more` visibility,
  busy state, and error retry.
- `npm run check`: lint, typecheck, 221 tests, build passed.

### P-09 browser retest — 24 December 2026

At `21f5de5`, [PR #53](https://github.com/Developits/Nuist-Pickleball-Club/pull/53)
tested the Profile component in Chromium at 390×844. Playwright routed
requests to the profile handler using a synthetic in-memory SQLite fixture.

- An invalid offset returned 400. A forced 503 at `offset=50` left all
  50 rows intact. Retry showed 55 unique matches in order and hid Load more.
- Completing another match between pages first left the count at 55/56.
  After the fix, a change in the total refreshed the first page. Load more
  then displayed all 56 unique matches, newest first.
- The four focused suites passed 35/35 and `npm run check` passed 239/239
  tests, lint, type checks and build. PR #53 merged at `ef4b166`.

## G14-04 challenge verification — UC-02 and UC-03

The original 11 challenge tests passed at `ef4b166`. Three new race tests
then failed: a stale edit replaced the roster after start, a stale delete
removed participants and wrote a false audit entry, and a stale start
returned 201 after a material edit. At `a5eb48a`, each write checks the
challenge state inside the same D1 batch. Migration 0015 already provides
the cascading participant deletion.

| Check in `tests/challenges.test.ts` | Verified result |
|---|---|
| `challenges: PUT/DELETE by id` | Non-creator PUT and DELETE return 403. Invalid player returns 400. |
| `expired challenge rejects edit and delete` | Both return 409. One expiry notification per tested recipient, no deletion audit. |
| `editing accepted teams revokes removed users` | Accepted deletion returns 409. Removed players and the old referee lose detail and acceptance access. Only the new roster receives invitations. The new referee cannot start until the retained opponent accepts again. |
| `pending deletion removes participants` | First deletion succeeds, repeat returns 404. One audit entry and one update per non-creator participant and referee. |
| `start wins against stale edit` and `start wins against stale delete` | Losing request returns 409. Challenge, match, both rosters, notifications and audit remain identical to the post-start snapshot. |
| `edit wins against stale start` and `stale start cannot recreate an edited and then deleted challenge` | Stale start returns 409 without creating a match or sending a start notification. |
| `stale referee accept` and `stale referee decline` | Delayed responses return 409. The started match stays locked and only one ready notification reaches the creator. |
| `an old invitation cannot approve the replacement roster` and `start checks current approvals` | An in-flight response cannot approve an edited team. Missing approvals block start even if the stored status says accepted. |

At `a5eb48a`, `node --test tests/challenges.test.ts` passed 18/18,
`node --test tests/matches.test.ts` passed 4/4 and `npm run check` passed
lint, type checks, 246/246 tests and the production build. Tests use
synthetic users and migrated in-memory SQLite. Race tests run a competing
handler after the first request reads the roster, before its writes.
These are deterministic API checks, not a production load test.

Review identified four additional failures at `f6b81d0` (the last two
rows). At `d88f9eb`, approval and readiness share a transaction. An edit
renews the invitation expiry, which guards in-flight responses against
roster changes. Start checks the current referee and player approvals.
`node --test tests/challenges.test.ts` passed 22/22 and `npm run check`
passed lint, type checks, 250/250 tests and build.

The private 19-page SRS opened locally. Figure 1 on page 4 includes UC-01 through
UC-07. See `docs/course/srs.html` for FR-CH-05. The private PDF stays
outside version control.

## Known limitations and open checks

- The upcoming-event card was verified by automated SSR tests and the
  hidden state was observed in the local demo because the demo seed
  contains no upcoming tournament. A populated event card screenshot
  would require a synthetic tournament fixture.
- Browser verification used Playwright Chromium CSS viewports, not a
  physical phone or a screen reader. No claim of physical-device or
  screen-reader certification is made.
- Original dashboard evidence was captured at revision `97d8012`;
  match-history pagination was verified at follow-up revision `219bd22`.
