# Test-Report Inputs — NUIST Pickleball Club (Group 14)

**Prepared by:** TM FAHIM FAISAL (Fahim)  
**Date:** 2026-12-24  
**Status:** Report-ready inputs gathered from committed team evidence; pending rows are explicitly marked. Leader assembles `docs/course/Test-Report.pdf` after resolving/marking gaps.  
**Sources:** [`team-index.md`](team-index.md), [`D-3.md`](D-3.md), [`bug-log.md`](bug-log.md), `docs/design/guest-evidence.md`, `docs/course/player-evidence.md`, `docs/course/srs.html`, `TASKS.md`.

## 1. Environment and revision

| Field | Value to report |
|---|---|
| Project | NUIST Pickleball Club — React SPA + Cloudflare Pages Functions + D1/SQLite |
| Node / npm | Node `v26.13.1`; npm `11.20.0` |
| Test runner | Node built-in `node --test`; TypeScript; ESLint; Vite 8.4.2 |
| Local runtime | Wrangler Pages dev at `http://localhost:8788`; local Cloudflare D1 |
| Browser evidence | Playwright Chromium; viewports 320×568, 375×667, 390×844, 768×1024, 1280×800, 1440×900 CSS px where stated |
| Synthetic accounts | Demo supervisor `202600000001` / `DemoSuper2026!`; demo players `202600000101`–`204`; extra synthetic accounts as listed in player evidence. No real student records or production sessions used. |
| Guest/public evidence revision | `f6dbbfe` / `f8b867b` (source-identical to main for guest scope), 2026-12-24 |
| Player evidence revision | `97d8012` main capture; pagination follow-up `219bd22` on `feat/profile-history-pagination` (local branch pending merge at collection) |
| Supervisor evidence revision | Implementation commits `0b9d297`, `fc8534a`, `784496d`; D-3 docs `73899f2`; integrated code revision `784496d` on `feat/supervisor-accessibility` |
| Integrated command verified | `npm run check` at `784496d`: lint pass, typecheck pass, **229/229 tests pass**, production build pass |
| Final release revision/tag | **Pending leader:** record frozen integrated commit and `v1.0-test` tag before final submission |
| Demo rehearsal evidence | Full G14-01 local rehearsal completed: supervisor segment at `e535e5f`; invitation/referee scoring/spectator live update/rankings segment at `c618044`. Evidence: `docs/course/evidence/demo/G14-01-rehearsal.md`, `rehearsal-results.json`, `full-rehearsal-results.json`, screenshots, `slide8-tournament-tests.txt`; slide/speaker notes `slide-speaker-notes.md` prepared for Nahidul review. |

## 2. Test plan

1. **Functional browser checks by role:** guest/public homepage (Rakib evidence), player Home/Profile states (Jafor evidence), supervisor tournaments/notices workflows (D-3 automated + pending browser matrix).
2. **Automated unit/API checks:** `node --test` covers auth/role guards, tournaments, notices, scoring, challenges, profile, UI validation/filter helpers and D1 migrations via in-memory SQLite (`tests/fakeD1.ts`).
3. **API contract checks:** valid and invalid status codes for supervisor tournament and notice routes; guest `401`, wrong role `403`, validation `400`, missing `404`, conflict `409`, success `200/201`.
4. **Responsive/accessibility checks:** phone/desktop widths, long names/text, keyboard focus order/visible focus, 200% zoom/text enlargement, reduced motion, named confirmations and focus restore.
5. **Failure/recovery checks:** missing assets/fallback, unavailable APIs with retry, failed saves retaining inputs, safe one-time retry, no duplicate writes, transfer-size budget.
6. **Defect/regression flow:** reproduce failure, write failing regression test where in scope, fix, rerun targeted test and full `npm run check`, record severity/fix/retest in `bug-log.md`.

## 3. Functional cases with actual evidence

Statuses below are actual recorded outcomes from committed evidence, not planned results. Pending browser QA cases are listed separately in section 3.1.

| ID | Role / area | Steps (summary) | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|---|
| G-01 | Guest / image failure | Abort all `*.webp`; load guest home at 390 and 1280. | Gallery uses SVG fallbacks; hero/courts show alt text; no horizontal overflow. | 4/4 gallery fallbacks, alt text shown, 0px overflow at both widths. | Pass | `docs/design/guest-evidence.md` |
| G-02 | Guest / notices API failure | Delay/abort `/api/notices`; load guest home. | Friendly unavailable message; Events link/section consistency; no overflow. | Warning shown; Events section/link intact; reload recovery clean; 0px overflow. | Pass | `docs/design/guest-evidence.md` |
| G-03 | Guest / tournaments API failure | Delay/abort `/api/public/tournaments`; reload after restore. | Warning while unavailable; event and notice titles appear after restore; stale error clears. | Warning shown; restored content visible; no stale error. | Pass | `docs/design/guest-evidence.md` |
| G-04 | Guest / quiet day | Return empty notices/tournaments responses. | Events section/navigation hidden; no empty placeholder sections. | Events hidden by `:not(:has(#events))`; no empty placeholder. | Pass | `docs/design/guest-evidence.md` |
| G-05 | Guest / navigation | At 390 and 1280 click section anchors, Join NPC, Sign in, browser Back and member tabs after demo sign-in. | Anchors resolve, auth routes and Back work, member tabs navigate. | All checks pass at both widths with 0 console errors. | Pass | `docs/design/guest-evidence.md` |
| G-06 | Guest / performance budget | Build at `f6dbbfe`; measure cold transfer and gzip assets. | JS ≤150 KB gzip, CSS ≤30 KB gzip, cold mobile ≤600 KB. | JS 98,507 B; CSS 8,469 B; cold mobile 510,369 B uncompressed; all pass. | Pass | `docs/design/guest-evidence.md` |
| P-01 | Player / new member | Sign in as synthetic new member with long display name. | Priority New challenge; guidance appears; no empty stats/charts/ranks; heading wraps. | Guidance and New challenge shown; long heading wraps; no overflow at six widths. | Pass | `docs/course/player-evidence.md` |
| P-02 | Player / invited state | Player has pending challenge where they must accept. | One priority card with inviter/details and Accept/Decline; no duplicate priority. | One `REVIEW INVITATION` card with challenge details and actions. | Pass | `docs/course/player-evidence.md` |
| P-03 | Player / active referee | Referee has accepted and started assigned match. | Resume scoring is single priority; no duplicate live spectator row. | `Resume scoring` card shown for match #8; no duplicate live row. | Pass | `docs/course/player-evidence.md` |
| P-04 | Player / returning stats | Select ranked category with completed matches. | Rank, rating, matches, W–L, win rate and five recent results in newest-first order. | Men's Singles shows Rank #1, 1614, 17 matches, 12–5, 71%, five recent results. | Pass | `docs/course/player-evidence.md` |
| P-05 | Player / provisional category | Select category with fewer than five matches. | Provisional label with progress; no numeric rank; stats stay category-specific. | `Provisional · 1 of 5 matches`, rating 1516, 1–0, 100%; no rank leak. | Pass | `docs/course/player-evidence.md` |
| P-06 | Player / empty season | Signed-in player has history but no current-season rating rows. | Distinct empty-season message plus recent history. | `No rated categories in this season yet.` plus Match #8 history. | Pass | `docs/course/player-evidence.md` |
| P-07 | Player / unavailable data | Return HTTP 500 for challenges/tournaments APIs while profile still loads. | Independent alerts/retry controls; unaffected stats remain rendered. | Independent alerts/Retry shown; Men's Singles statistics remain visible. | Pass | `docs/course/player-evidence.md` |
| P-08 | Player / profile detail | Open own profile from Me tab. | Current-season stats, provisional progress, full match detail rows and trophies state. | Stats, provisional progress, match #6 participants/score/outcome and `No trophies yet.` shown. | Pass | `docs/course/player-evidence.md` |
| P-09 | Player / history pagination | Use 55-match dataset: request newest 50 then `?offset=50`; test invalid offset and UI load/merge/retry. | Pages 50+5, dedupe by match id, `Load more` shows count/busy/error retry; invalid offset 400. | 55-match tests, invalid offset 400, client URL tests and Profile merge/retry tests pass (25 focused tests at `219bd22`). | Pass (automated/SSR evidence) | `docs/course/player-evidence.md` follow-up section |
| S-01 | Supervisor / stale tournament delete | Race registration opening between load and guarded delete batch. | `409`; tournament remains `registration_open`; categories/audit preserved. | Race test returns `409`; categories count unchanged; zero delete audit rows. | Pass (automated; browser D3-05 pending) | `tests/tournaments.test.ts` · `feat/supervisor-accessibility` `0b9d297` |
| S-02 | Supervisor / draft edit validation | Supervisor updates draft fields; guest/player attempt access; invalid body submitted. | Valid edit 200 and one update audit; guest 401/player 403; invalid 400 with no audit. | Automated tests confirm roles, partial draft edit, validation and single audit row. | Pass (automated) | `tests/tournaments.test.ts` |
| S-03 | Supervisor / immutable/occupied records | Delete draft with existing entry; edit/delete completed event. | All return `409`; data/categories/audit remain intact. | All `409`; dependents and fields unchanged; zero mutation audit rows. | Pass (automated) | `tests/tournaments.test.ts` |
| S-04 | Supervisor / notice validation & roles | Guest/player call supervisor notice routes; supervisor sends blank/missing/invalid fields and missing IDs. | Guest 401, player 403, invalid 400, missing 404; no mutation/audit on rejects. | All status codes verified; zero rejected-write notices/audit rows. | Pass (automated) | `tests/noticesSearch.test.ts` |
| S-05 | Supervisor / pin & repeat delete | Edit pinned notice; delete twice; check public order. | Pin remains true; one update audit; first delete 200, repeat 404; one delete audit; public list updates. | Pin/order preserved; repeated delete 404; audit counts exactly one per action; public list reflects changes. | Pass (automated) | `tests/noticesSearch.test.ts` |
| S-06 | Supervisor / UI controls | Verify source and unit tests for filters, validation messages, retry paths, dialog roles/focus and route guard. | Helpers validate/filter correctly; accessible dialog/focus hooks and route guard source checks pass. | `supervisorUi` 5/5 and `a11y` 8/8 tests pass on integrated `784496d`. | Pass (automated; browser D3 pending) | `tests/supervisorUi.test.ts`, `tests/a11y.test.ts` |

### 3.1 Pending browser QA cases (do not mark Pass yet)

`docs/course/test-evidence/D-3.md` defines D3-01–D3-14 for supervisor UI, roles, failed saves, long text, responsive matrix, 200% zoom, reduced motion, keyboard-only flow and slow network. Current status for all 14: **NOT RUN**; expected screenshot paths are defined in `docs/course/test-evidence/D-3.md` and `docs/design/supervisor-evidence/README.md`.

## 4. Unit and integration test results (≥5 required)

| # | Command | Scope | Result | Revision / source |
|---|---|---|---|---|
| 1 | `npm run check` | Lint + typecheck + all tests + build | **Pass — 229/229 tests, build pass** | Integrated branch `784496d` (Fahim run 2026-12-24) |
| 2 | `node --test tests/tournaments.test.ts` | Tournament lifecycle, roles, stale delete, immutability | **10/10 pass** | `0b9d297`; included in 229 run |
| 3 | `node --test tests/noticesSearch.test.ts` | Notice validation, pin preservation, role gates, search/teasers | **6/6 pass** | `fc8534a`; included in 229 run |
| 4 | `node --test tests/supervisorUi.test.ts tests/a11y.test.ts` | Filters, form validation, named dialog/retry/route source invariants | **13/13 pass** | `784496d`; included in 229 run |
| 5 | `node --test src/lib/playerDashboard.test.ts tests/playerDashboard.test.ts tests/playerProfile.test.ts` | Player dashboard model, Home SSR, Profile SSR | **28/28 pass** (latest follow-up evidence) | `219bd22` on `feat/profile-history-pagination` (teammate evidence) |
| 6 | `node --test tests/publicViews.test.ts tests/uiApi.test.ts tests/playerProfile.test.ts` | Paginated profile API/client/UI | **25/25 pass** | `219bd22` teammate evidence |
| 7 | `npm run check` | Player evidence integrated run | **221/221 pass** (teammate evidence) | `219bd22` teammate evidence; main evidence version reported 219/219 at `97d8012` |

## 5. Valid and invalid API checks (actual)

### Tournaments — supervisor routes

| Method / path | Actor / input | Expected | Actual | Evidence |
|---|---|---|---|---|
| `GET /api/supervisor/tournaments` | Guest | 401 | 401 | `tests/tournaments.test.ts` |
| `GET /api/supervisor/tournaments` | Player | 403 | 403 | `tests/tournaments.test.ts` |
| `GET /api/supervisor/tournaments/:id` | Guest / player | 401 / 403 | 401 / 403 | `tests/tournaments.test.ts` |
| `POST /api/supervisor/tournaments` | Player | 403 | 403 | `tests/tournaments.test.ts` |
| `POST /api/supervisor/tournaments` | Duplicate category / reversed dates | 400 | 400 | `tests/tournaments.test.ts` |
| `POST /api/supervisor/tournaments` | Supervisor valid draft | 201 | 201 + `tournament.create` audit | `tests/tournaments.test.ts` |
| `PUT /api/supervisor/tournaments/:id` | Guest / player | 401 / 403 | 401 / 403 | `tests/tournaments.test.ts` |
| `PUT /api/supervisor/tournaments/:id` | Blank title / reversed dates / unexpected field | 400 | 400; stored data/audit unchanged | `tests/tournaments.test.ts` |
| `PUT /api/supervisor/tournaments/:id` | Supervisor valid draft partial edit | 200 | 200; fields updated, one update audit | `tests/tournaments.test.ts` |
| `PUT /api/supervisor/tournaments/:id` | Completed tournament | 409 | 409; fields/audit unchanged | `tests/tournaments.test.ts` |
| `DELETE /api/supervisor/tournaments/:id` | Guest / player | 401 / 403 | 401 / 403 | `tests/tournaments.test.ts` |
| `DELETE /api/supervisor/tournaments/:id` | Draft with existing entry | 409 | 409; entry/categories/audit preserved | `tests/tournaments.test.ts` |
| `DELETE /api/supervisor/tournaments/:id` | Stale status `registration_open` race | 409 | 409; categories preserved, zero delete audit | `tests/tournaments.test.ts` (`0b9d297`) |
| `DELETE /api/supervisor/tournaments/:id` | Completed event | 409 | 409; unchanged | `tests/tournaments.test.ts` |
| `DELETE /api/supervisor/tournaments/:id` | Empty draft | 200 | 200; categories cascade; one delete audit | `tests/tournaments.test.ts` |

### Notices — public and supervisor routes

| Method / path | Actor / input | Expected | Actual | Evidence |
|---|---|---|---|---|
| `GET /api/notices` | Public list | 200 | 200; pinned-first order, updates after create/update/delete | `tests/noticesSearch.test.ts` |
| `POST /api/supervisor/notices` | Guest / player | 401 / 403 | 401 / 403; no mutation | `tests/noticesSearch.test.ts` |
| `POST /api/supervisor/notices` | Blank title/body, missing body, bad `pinned`, unexpected field, malformed JSON | 400 | 400; zero notices/audit | `tests/noticesSearch.test.ts` |
| `POST /api/supervisor/notices` | Supervisor valid create (pinned/plain) | 201 | 201 + `notice.create` audit | `tests/noticesSearch.test.ts` |
| `PUT /api/supervisor/notices/:id` | Guest / player | 401 / 403 | 401 / 403; no mutation | `tests/noticesSearch.test.ts` |
| `PUT /api/supervisor/notices/:id` | Blank field / unexpected field | 400 | 400; original notice unchanged | `tests/noticesSearch.test.ts` |
| `PUT /api/supervisor/notices/:id` | Missing ID / 9999 / malformed ID | 404 | 404; no audit | `tests/noticesSearch.test.ts` |
| `PUT /api/supervisor/notices/:id` | Supervisor valid edit of pinned notice | 200 | 200; `pinned: true` preserved; one update audit | `tests/noticesSearch.test.ts` |
| `DELETE /api/supervisor/notices/:id` | Guest / player | 401 / 403 | 401 / 403 | `tests/noticesSearch.test.ts` |
| `DELETE /api/supervisor/notices/:id` | Valid then repeated delete | 200 then 404 | 200 then 404; one delete audit; public list omits notice | `tests/noticesSearch.test.ts` |
| `POST /api/supervisor/notices/pin` | Guest / player / missing ID | 401 / 403 / 404 | 401 / 403 / 404; supervisor valid pin 200 | `tests/noticesSearch.test.ts` |
| `POST /api/supervisor/notices/delete` (legacy) | Guest / player / missing / repeated | 401 / 403 / 404 | 401 / 403 / 404; valid 200; repeat 404; one audit | `tests/noticesSearch.test.ts` |

## 6. Severity, fix status and regression evidence

| Defect | Severity | Status | Fix commit | Regression / retest evidence |
|---|---|---|---|---|
| BUG-001 — stale tournament draft delete returned 200 and removed categories/audit instead of rejecting conflict | P1 | **Verified** | `0b9d297` | Failing race test first reproduced `200 !== 409`; after atomic guarded batch, `node --test tests/tournaments.test.ts` 10/10 pass; integrated `npm run check` 229/229 pass. Test: `tournaments: stale draft deletion returns 409 and preserves categories and audit`. |
| BUG-002 — non-supervisor `#/supervisor` route left blank view without redirect | P2 | **Verified** | `784496d` | Source test `App redirects non-supervisors away from the supervisor view` passes; browser D3-01 PASS at `6c66a14` (guest/player API 401/403, redirect to `#/home`, Back non-admin, pageErrors 0). |
| BUG-003 — supervisor 409 conflict alert was cleared immediately by list reload; entry-delete wording claimed status changed | P2 | **Verified** | `bea06b6` | Regression test `supervisor conflict messages persist after reloading the list` added; `node --test tests/a11y.test.ts` 9/9 pass; `npm run check` 230/230 pass; D3-05/D3-06 browser PASS with persistent alerts. |
| BUG-004 — long unbroken tournament/notice text expanded page to 45,872px at 320px | P2 | **Verified** | `c21f0df` | Regression test `long unbroken supervisor content is constrained and can wrap`; D3-10 rerun at 320px gave doc/body 305px, card 271px, title 239px, notice 229px; pageErrors 0; screenshots `supervisor-320-long-text.png`, `notices-320-long-text.png`. |
| BUG-005 — 200% text zoom at 390px expanded doc to 557px via header/forms/headings/audit rows | P2 | **Verified** | `ad04965` | Regression test `200% zoom constraints keep header, headings and audit list wrapping`; D3-12 rerun gave viewport 390/doc-body 375, badControls 0; reduced motion pass; a11y 11/11; full `npm run check` 232/232 pass; screenshots `supervisor-zoom-200-390.png`, `notices-zoom-200-390.png`, `supervisor-reduced-motion-390.png`. |

## 7. Pending items / risks for final report

1. **Supervisor browser QA:** D3-01–14 all PASS; all 41/41 manifest evidence files captured. D3-08 phone failed-save retry, responsive matrix, 200% zoom, reduced motion, keyboard and slow-network evidence complete. Only final Test-Report assembly remains pending leader review.
2. **Nahidul database/integration evidence:** no dedicated G14-02 database review artifact and no G14-11 scoring/performance integrated evidence file found in committed repository docs. Request exact items in [`nahidul-checklist.md`](nahidul-checklist.md). Existing migration 0015 status comes from `TASKS.md`, not an independent evidence file.
3. **Player pagination branch:** latest evidence at `219bd22` reports 221 tests and full history pagination; `origin/main` evidence at `97d8012` reports 219. Confirm merge/freeze revision before final counts.
4. **Guest performance limits:** guest evidence notes no throttling/Lighthouse lab metrics and external Google Fonts; report as limitations, not failures.
5. **Final PDF:** `docs/course/Test-Report.pdf` not assembled here; these inputs are ready for Nahidul to merge missing evidence, finalize counts/revision and export under `docs/course/submission.md`.
