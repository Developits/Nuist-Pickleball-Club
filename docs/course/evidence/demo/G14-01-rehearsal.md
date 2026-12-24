# G14-01 — Demo Rehearsal and Slide Evidence

**Owner:** TM FAHIM FAISAL (Fahim)  
**Date:** 2026-12-24 (CST)  
**Exact captured revisions:** supervisor run `e535e5f2a6243c4f88a0130731f28036b1d2c84a`; full invitation/scoring/spectator/rankings run `c618044322cc49a4d20a62bbfaa7e1d688874ef6`  
**Code-equivalent revision:** `784496d` (tested by `npm run check`; later commits are evidence/docs only)  
**Base URLs:** supervisor rehearsal `http://127.0.0.1:8798`; full isolated flow `http://127.0.0.1:8799` (local `wrangler pages dev --local`)  
**Environment:** Node `v26.13.1`; Google Chrome `159.0.8154.112`; Playwright Chromium via Chrome channel; local synthetic D1.

**Local fallback verification:** `/api/health` returned `200 {"ok":true,"service":"nuist-pickleball-club",...}`; synthetic demo accounts signed in through UI/API; no production session, secret, or real student record was used.

## Browser rehearsal result — PASS (all G14-01 demo flows)

### A. Supervisor segment — `e535e5f`, 390×844 and 1280×800

Script: `/tmp/opencode/fahim-g14-01-rehearsal.cjs` (local helper; not committed). Machine-readable run record: [`rehearsal-results.json`](rehearsal-results.json).

| Check | Result |
|---|---|
| Supervisor sign-in through guest **Sign in** UI with demo supervisor `202600000001` | PASS — `/api/auth/login` 200; Manage action visible; page errors 0 |
| Open supervisor view (`Manage` → `#/supervisor`) | PASS — tournaments and notices manager loaded |
| Create tournament draft through UI (`Campus Doubles Social`, dates `2027-04-01`–`2027-04-03`, venue `Rehearsal Court`) | PASS — draft saved once, status announced |
| Search by `Campus`, filter status `Draft`, clear filters | PASS — `Showing 1 of N tournaments.`; clear restored list |
| Edit draft | PASS — Edit focuses title input; title/venue changed and saved once |
| Delete draft with named dialog | PASS — dialog names `Campus Doubles Social 2027`; Cancel restores focus to Delete draft; confirm deletes draft and updates status |
| Create pinned notice (`Friday club night courts open`) | PASS — publish succeeded; `Pinned` badge shown in manager |
| Edit pinned notice | PASS — title/body updated, `Pinned` state preserved |
| Delete notice with named dialog | PASS — Cancel/confirm paths work; notice removed; `/api/notices` no longer contains synthetic notice |
| Desktop 1280×800 supervisor tournaments/notices views | PASS — screenshots captured; horizontal overflow `0px`; page errors `[]` |
| Rehearsal cleanup | PASS — original demo data restored: tournaments `['Spring Registration Open']`; notices `['Welcome to the demo club night']` |

### B. Invitation, referee scoring, spectator live update and rankings — `c618044`, isolated local D1

Isolated persistence directory `/tmp/opencode/g14-01-state` (fresh migrations 0001–0015 + demo seed; temp only, not committed). Script: `/tmp/opencode/fahim-g14-01-full-rehearsal.cjs`. Machine-readable run record: [`full-rehearsal-results.json`](full-rehearsal-results.json).

| Flow | Steps rehearsed | Observed result | Screenshot / evidence |
|---|---|---|---|
| Invitation | Synthetic Alex Morgan creates singles challenge vs Ben Carter with referee Grace Liu; Ben signs in through UI and opens Home. | `REVIEW INVITATION`, `Men's Singles · Alex Morgan vs Ben Carter`, `Challenge #1 · Invited by Alex Morgan`, Accept/Decline shown. Ben clicks **Accept** through UI. | [`invitation-390.png`](invitation-390.png); `full-rehearsal-results.json → challenge.checks[1..2]` |
| Referee scoring | Grace signs in through UI, accepts assignment, opens challenges, starts match, completes coin call/flip, serve choice, side choice, first servers, Start game, scores rallies, handles switch-side modal, submits result. | Live scoring reachable from match start; score reached 3–0 on screen; submitted completed game; scoring overlay closed. | [`referee-scoring-390.png`](referee-scoring-390.png), [`referee-scoring-complete-390.png`](referee-scoring-complete-390.png); `checks[3..6]` |
| Spectator live update (everyday) | Non-referee participant Ben views active challenge while Grace continues scoring; after one more rally page updates without manual reload. | `Live 3–0` visible; after next rally text changed to updated live score within polling interval. | [`spectator-live-challenge-390.png`](spectator-live-challenge-390.png), [`spectator-live-update-390.png`](spectator-live-update-390.png) |
| Rankings | After match submit, Alex opens `#/leaderboard` at 390px (`Men's Singles`, current season). | Leaderboard shows updated Alex `1633` (10W–3L, 77%, Rank #1) and Ben `1542` (6W–5L, 55%, Rank #2); API returns Alex 1633.041 / Ben 1541.959, 13/11 matches. | [`rankings-390.png`](rankings-390.png); `full-rehearsal-results.json → challenge.leaderboard` |
| Tournament spectator live update | Supervisor API creates/publishes synthetic mens singles tournament with Alex vs Ben, referee Grace; Grace starts fixture; signed-in member Chen opens public tournament detail page. | Page load shows `Game 1: 0–0`; after Grace records one rally via API, page updates without reload to `Game 1: 1–0 · Serving: Team 1` (SSE channel). | [`tournament-spectator-390.png`](tournament-spectator-390.png), [`tournament-spectator-live-390.png`](tournament-spectator-live-390.png); `full-rehearsal-results.json → tournament.checks` |

- Phone page errors: Ben and Grace page error arrays both `[]`; tournament spectator `pageErrors: []`.
- Full run accounts: `202600000001` supervisor, `202600000101` Alex, `202600000102` Ben, `202600000103` Chen (spectator), `202600000203` Grace (referee). Synthetic local only.
- Isolated state means no production/shared D1 data was modified by the full flow run.

## Slide 6 evidence — supervisor tournament and notices screens

All supervisor screenshots are from the rehearsal at `e535e5f`, synthetic local data only.

| File | Viewport | Use / caption |
|---|---|---|
| [`supervisor-tournaments-390.png`](supervisor-tournaments-390.png) | 390×844 | Slide 6 phone: search/filter controls and tournament draft card (`Campus Doubles Social`) with actions. |
| [`supervisor-notices-390.png`](supervisor-notices-390.png) | 390×844 | Slide 6 phone: notice search, pinned notice card with Edit/Unpin/Delete and existing demo notice. |
| [`supervisor-tournaments-1280.png`](supervisor-tournaments-1280.png) | 1280×800 | Slide 6 desktop: tournaments panel with filters/card and navigation. |
| [`supervisor-notices-1280.png`](supervisor-notices-1280.png) | 1280×800 | Slide 6 desktop: notices manager card and audit log entries from the synthetic rehearsal. |

**Slide 4/5 bonus captures available from this rehearsal:** [`invitation-390.png`](invitation-390.png) (real phone invitation state), [`referee-scoring-390.png`](referee-scoring-390.png) / [`referee-scoring-complete-390.png`](referee-scoring-complete-390.png) (large-target scoreboard), [`rankings-390.png`](rankings-390.png) (leaderboard after result), [`tournament-spectator-live-390.png`](tournament-spectator-live-390.png) (live tournament spectator page). Use only with slide captions labelled synthetic local demo at `c618044`.

Suggested slide 6 caption: “Supervisor view: create/manage tournament drafts and notices; search/filter, named confirmations and audit trail on phone and desktop.” Label screenshots as synthetic local demo data, revision `e535e5f`.

## Slide 8 evidence — real issue, fix and retest

**Selected real issue:** `BUG-001` — stale draft tournament deletion race (from `docs/course/test-evidence/bug-log.md`).

### Problem to explain on slide

A supervisor deletes a draft while another tab/session opens its registration. The old `onRequestDeleteTournament` batch:

1. deleted `tournament_categories` unconditionally;
2. deleted the tournament with `WHERE status = 'draft'`;
3. inserted a `tournament.delete` audit row;
4. returned `200` without checking whether the guarded tournament delete changed any row.

When status changed to `registration_open` between load and batch, the endpoint could return `200` while deleting categories and writing delete audit history even though the tournament remained.

### Expected vs actual

- **Expected:** stale deletion returns `409`; tournament status/categories/audit remain intact.
- **Actual before fix:** stale-race test observed `200 !== 409`; categories were removed and a delete audit could be written.

### Fix

Commit `0b9d297` (`functions/lib/tournaments.ts`):
- replaced the unguarded batch with one atomic guarded batch;
- audit insert uses `SELECT ... WHERE EXISTS` on the same draft/empty guard;
- tournament delete repeats the draft + no entries/fixtures guard;
- categories disappear only through the `tournament_categories` FK cascade when the tournament row actually deletes;
- handler returns `409` when the guarded delete reports zero changed rows.

### Retest evidence

- Focused test: `tournaments: stale draft deletion returns 409 and preserves categories and audit` in `tests/tournaments.test.ts`.
- Command run for slide evidence: `node --test tests/tournaments.test.ts` → **10/10 pass** (full output: [`slide8-tournament-tests.txt`](slide8-tournament-tests.txt)).
- Full suite: `npm run check` at `784496d` → lint pass, typecheck pass, **229/229 tests pass**, production build pass.
- Bug log status: **Verified** at `0b9d297`.

Suggested slide 8 caption: “Real issue found in testing: a stale tournament deletion could return 200 instead of 409 and remove categories/audit. Fixed with an atomic guarded batch; regression test and 229-test suite pass. Browser D-3 cases remain pending.”

## Slide and speaker contributions for Nahidul

Detailed speaker notes, captions and demo transition cues are in [`slide-speaker-notes.md`](slide-speaker-notes.md). Nahidul owns `docs/course/Presentation.pptx`; Fahim supplies the evidence and speaker script for slides 4/5/6/8 without directly editing the PPT.

## Status and boundaries

- **G14-01 rehearsal:** all five required demo flows exercised on local fallback: sign-in, invitation, referee scoring, spectator updates (everyday live card + tournament SSE spectator page), rankings; plus G14-10 supervisor tournament/notices flow. All checks passed; no page errors.
- Existing pending D-3 browser QA cases D3-01–D3-14 remain separate from this rehearsal; they are defined in `docs/course/test-evidence/D-3.md`.
- Screenshots contain synthetic local demo data only and are safe for slides; do not replace them with production/private data.
- Published deck assembly/rehearsal confirmation remains with Nahidul; slide/speaker notes above are prepared for his review.
