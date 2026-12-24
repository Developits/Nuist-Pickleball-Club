# Test-Report Evidence — Team Index

**Prepared by:** TM FAHIM FAISAL (Fahim)  
**Date:** 2026-12-24  
**Integrated evidence branch revision:** `784496d` (`feat/supervisor-accessibility` on current `origin/main` base)  
**Status:** Team evidence gathered; supervisor QA D3-01–14 PASS with 41/41 evidence files; Nahidul's database/integration evidence remains pending. Do not publish `Test-Report.pdf` until pending rows are closed or explicitly marked pending by the leader.

## Purpose

This index collects every real evidence source available for the course `Test-Report.pdf` and records gaps without fabricating results. The report-ready structure, functional cases, unit results and API matrix are in [`test-report-inputs.md`](test-report-inputs.md). The checklist for the leader is in [`nahidul-checklist.md`](nahidul-checklist.md).

## Evidence inventory

| Member | Task / scope | Evidence artifact | Revision / date | Verified results | Gaps / notes |
|---|---|---|---|---|---|
| Rakib Nur Alam | G14-07 concept/permissions; G14-08 public home, gallery, motion, nav | `docs/design/guest-evidence.md`; `docs/wireframes/permissions.md`; `docs/wireframes/screens.pdf`; `docs/wireframes/screens.html`; `docs/wireframes/concepts/{a,b,c}-{390,1280}.png`; guest screenshots under `docs/design/redesign/` | `f6dbbfe` / `f8b867b` (source-identical to main for guest scope), 2026-12-24 | Missing images: 4/4 SVG fallback at 390 and 1280, 0px overflow. API failure/restore: notices/tournaments warnings, Events nav consistency, recovery pass. Transfer: gzip JS 98,507 B ≤150 KB; CSS 8,469 B ≤30 KB; cold mobile 510,369 B ≤600 KB. Guest anchors/Join/Sign in/Browser Back/member tabs pass at 390 and 1280; 0 console errors. Logo decision recorded. | No network throttling; LCP/INP/CLS and Lighthouse lab not measured; Google Fonts external CSS remains a known deviation flagged to Nahidul. |
| Jafor Abdullah Bin | G14-09 player dashboard/profile; G14-04 SRS and use cases | `docs/course/player-evidence.md`; `docs/course/srs.html`; player screenshots under `docs/course/evidence/player/`; local leader copy `docs/course/private/SRS.pdf` (not committed) | Main evidence: `97d8012` / 2026-12-24; pagination follow-up evidence: `219bd22` on `feat/profile-history-pagination` (local branch, not yet merged to `origin/main` at collection time) | Main evidence reports `npm run check` 219 tests pass; follow-up reports 221 tests pass. Player model 8/8; Player Home SSR 9/9; Profile SSR 6/6 main / 11/11 follow-up; focused combined 23→28; pagination focused 25/25. 8 synthetic states pass, including long name, invited, active referee, returning, provisional, empty season, profile, unavailable data. Responsive/keyboard/reduced motion checks recorded. SRS has FR-PH/FR-PROF traceability. | Upcoming event browser screenshot not captured (hidden in seed; automated tests cover present/absent); browser checks used Playwright Chromium, not physical phone/screen reader. Follow-up pagination branch needs merge/coordination before final integrated count. |
| TM Fahim Faisal | G14-10 supervisor UI/accessibility; G14-03 tournament checks; G14-05 notice checks; D-3/bug log | `docs/course/test-evidence/D-3.md`; `docs/course/test-evidence/bug-log.md`; `tests/tournaments.test.ts`; `tests/noticesSearch.test.ts`; `tests/supervisorUi.test.ts`; `tests/a11y.test.ts`; `src/lib/supervisorUi.ts`; `src/components/ConfirmDeleteDialog.tsx`; `src/components/SupervisorTournaments.tsx`; `src/components/NoticesManager.tsx`; `src/App.tsx`; demo rehearsal/slide evidence: `docs/course/evidence/demo/G14-01-rehearsal.md`, `rehearsal-results.json`, `full-rehearsal-results.json`, `slide-speaker-notes.md`, all demo screenshots and `slide8-tournament-tests.txt` | Code commits `0b9d297`, `fc8534a`, `784496d`; docs `73899f2`; integrated code revision `784496d` | Automated at `784496d`: tournaments 10/10, notices 6/6, supervisorUi+a11y 13/13; final `npm run check` at `ad04965` 232/232 tests + build pass. Real defects logged: BUG-001 stale delete race; BUG-002 route guard; BUG-003 conflict alert persistence; BUG-004 long text overflow; BUG-005 200% zoom overflow — all fixed/verified. | D-3 browser QA D3-01–14 all PASS; all 41 file paths in `docs/design/supervisor-evidence/` captured (33 manifest rows) including failed-save, zoom, reduced motion, keyboard and slow network evidence. |
| Islam Md Nahidul (leader) | G14-02 database/integration; G14-11 shared design/scoring; G14-06 integration/delivery | Existing artifacts only: `docs/RUNBOOK.md`, `docs/api/endpoints.md`, `docs/api/crud.md`, migration `0015_course_foreign_keys.sql`, `TASKS.md` status notes | Migration 0015 applied locally/remotely Dec 23 per TASKS; no dedicated report evidence file found in repo | TASKS notes remote FK check zero violations, fresh schema import 23 tables/11 FKs. Current integrated branch run by Fahim at `784496d` verified 229/229 tests. | **Pending request:** database constraint/gap tests (invalid participant, orphan row, referenced user removal on disposable D1), populated upgrade/deletion review, cascade/`matches.challenge_id`/3NF review, scoring/live/performance integrated verification, final freeze revision and final Test-Report assembly. See [`nahidul-checklist.md`](nahidul-checklist.md). |

## Screenshot and artifact counts

- Guest evidence screenshots/pages: six concept PNGs and five captured guest PNGs referenced in `docs/design/guest-evidence.md`, plus wireframes PDF/HTML.
- Player evidence screenshots: 11 PNGs under `docs/course/evidence/player/`.
- Supervisor evidence paths: all 41 file paths in `docs/design/supervisor-evidence/README.md` (33 manifest rows) captured for D3-01–14.
- Documentation files already committed: `docs/course/player-evidence.md`, `docs/course/srs.html`, `docs/design/guest-evidence.md`, `docs/wireframes/permissions.md`, `docs/course/test-evidence/D-3.md`, `docs/course/test-evidence/bug-log.md`.

## Required requests for remaining evidence

### Nahidul (leader) — required before final Test-Report

1. **G14-02 database evidence:** disposable local D1 tests for invalid participant, orphaned historical row and referenced user removal; populated upgrade/deletion behavior; cascade/`matches.challenge_id`/3NF review notes; migration 0015 existing result record.
2. **G14-11 scoring/integration evidence:** final integrated `npm run check` output/count and revision; scoring accuracy/live-update/performance verification; frozen build/tag revision.
3. **Test-Report assembly inputs:** use [`test-report-inputs.md`](test-report-inputs.md), add missing database/scoring sections, complete or explicitly mark pending D-3 browser QA, then produce `docs/course/Test-Report.pdf` and verify the submission checklist.
4. **Board status handoff:** update `TASKS.md` after review; Fahim's done/remaining list is in [`nahidul-checklist.md`](nahidul-checklist.md).

### Jafor — coordination note

- Evidence is collected from `docs/course/player-evidence.md`. The latest pagination follow-up (`219bd22` / `abd7144`, 221 tests) is on local branch `feat/profile-history-pagination`; merge/coordinate it before final report counts are frozen.

### Rakib — coordination note

- Evidence is collected from `docs/design/guest-evidence.md` and wireframes. No extra artifact requested for Test-Report unless the final integrated revision changes guest assets/transfer sizes.

### Fahim — remaining before Test-Report finalization

- [x] D3-01–14 browser QA executed at `c21f0df` / `ad04965`; all 41 manifest files captured under `docs/design/supervisor-evidence/`; BUG-002 browser retest verified; BUG-004/005 fixed and verified.
- [x] `npm run check` at final code revision `ad04965` → 232/232 tests pass + build; update final report revision if further code changes occur.

## Current Test-Report completeness snapshot

| Submission requirement | Input ready? | Source / gap |
|---|---|---|
| Environment and revision | Partially ready | Environment from player/guest evidence + Fahim runs; final integrated revision/tag pending leader |
| Test plan | Yes | `test-report-inputs.md` section 2 |
| ≥15 functional cases across roles with steps/expected/actual/Pass-Fail | Yes — 20 evidence cases + D3-01–14 browser PASS | Guest/player browser evidence + supervisor automated/API + full D3 browser QA at `c21f0df`/`ad04965` |
| ≥5 unit results | Yes | 7 command results in `test-report-inputs.md`; final check 232/232 |
| Valid and invalid API checks | Yes | Tournament/notice API matrix in `test-report-inputs.md` |
| Severity, fix status and regression evidence | Yes | BUG-001 through BUG-005 verified in `bug-log.md` and inputs |
| Final `Test-Report.pdf` | No — pending leader assembly | Nahidul database/scoring evidence pending + leader PDF export |
