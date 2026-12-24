# G14-01 — Demo Rehearsal and Slide Evidence

**Owner:** TM FAHIM FAISAL (Fahim)  
**Date:** 2026-12-24 (CST)  
**Exact captured revision:** `e535e5f2a6243c4f88a0130731f28036b1d2c84a` (`e535e5f`)  
**Code-equivalent revision:** `784496d` (tested by `npm run check`; later commits are evidence/docs only)  
**Base URL:** `http://127.0.0.1:8798` (local full-stack `wrangler pages dev --local` fallback)  
**Environment:** Node `v26.13.1`; Google Chrome `159.0.8154.112`; Playwright Chromium via Chrome channel; local synthetic D1.

**Local fallback verification:** `/api/health` returned `200 {"ok":true,"service":"nuist-pickleball-club","timestamp":"2026-12-24T01:46:25.156Z"}`; synthetic demo supervisor `202600000001` signed in through the UI at phone and desktop widths. No production session, secret or real student record was used.

## Browser rehearsal result — PASS

Rehearsal script: `/tmp/opencode/fahim-g14-01-rehearsal.cjs` (local evidence helper; not committed). Machine-readable run record: [`rehearsal-results.json`](rehearsal-results.json).

### Phone 390×844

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
| Delete notice with named dialog | PASS — Cancel path and confirm path work; notice removed; `/api/notices` no longer contains synthetic notice |
| Page errors | PASS — `[]` |

### Desktop 1280×800

| Check | Result |
|---|---|
| Supervisor login and open `#/supervisor` | PASS — loaded at 1280×800 |
| Supervisor tournaments screenshot | PASS |
| Notices manager + audit log screenshot | PASS |
| Horizontal page overflow | PASS — `0px` |
| Page errors | PASS — `[]` |

### Rehearsal cleanup verification

After the run, synthetic rehearsal records are gone. API check returned only the original demo data:

```text
tournaments: ['Spring Registration Open']
notices: ['Welcome to the demo club night']
```

This confirms the rehearsal did not leave a duplicate tournament/notice in local D1.

## Slide 6 evidence — supervisor tournament and notices screens

All screenshots are current revision captures from the rehearsal above, synthetic local data only.

| File | Viewport | Use / caption |
|---|---|---|
| [`supervisor-tournaments-390.png`](supervisor-tournaments-390.png) | 390×844 | Slide 6 phone view: supervisor search/filter controls and tournament draft card (`Campus Doubles Social`) with Edit, Delete draft, Open registration actions. |
| [`supervisor-notices-390.png`](supervisor-notices-390.png) | 390×844 | Slide 6 phone view: notice search, pinned notice card (`Friday club night courts open`) with Edit, Unpin/Delete actions plus existing demo notice. |
| [`supervisor-tournaments-1280.png`](supervisor-tournaments-1280.png) | 1280×800 | Slide 6 desktop view: supervisor tournaments panel with filters/card and navigation layout. |
| [`supervisor-notices-1280.png`](supervisor-notices-1280.png) | 1280×800 | Slide 6 desktop view: notice manager card and audit log entries (`notice.update`, `notice.delete`) from the synthetic rehearsal. |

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

## Rehearsal status and remaining team/slide notes

- Fahim's G14-01 supervisor rehearsal is **complete** and cleaned up; local fallback verified.
- Current screenshots cover slides 6 (supervisor tournaments/notices) and 8 (real issue/fix/retest); `rehearsal-results.json` and `slide8-tournament-tests.txt` provide machine-readable evidence.
- Full-team demo sequence (invitation, referee scoring, spectator live scoreboard, rankings) depends on the other members' evidence/party rehearsal: player evidence `docs/course/player-evidence.md`, guest evidence `docs/design/guest-evidence.md`, and the integrated automated suite (`229/229` at `784496d`). Fahim did not claim a browser rehearsal of those teammate-owned flows in this record.
- Existing pending D-3 browser QA cases D3-01–D3-14 are separate from this rehearsal; see `docs/course/test-evidence/D-3.md`.
- Screenshots are synthetic local demo data and safe to include in slides; do not replace them with production/private data.
