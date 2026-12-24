# Test-Report Evidence — Team Index

**Prepared by:** TM FAHIM FAISAL (Fahim)  
**Date:** 2026-12-24  
**Integrated evidence branch revision:** `bcee506` on `fix/d3-browser-qa-test-report` (latest application change `ad04965`)

**Status:** Team evidence gathered; supervisor QA D3-01–14 PASS with 41/41 evidence files across 33 manifest rows; `docs/course/test-report.html` and `docs/course/Test-Report.pdf` assembled and verified with Nahidul's database/integration and final freeze evidence explicitly marked as pending limitations (not fabricated).

## Purpose

This index collects every real evidence source available for the course `Test-Report.pdf` and records gaps without fabricating results. The report-ready structure, functional cases, unit results and API matrix are in [`test-report-inputs.md`](test-report-inputs.md). The checklist for the leader is in [`nahidul-checklist.md`](nahidul-checklist.md).

## Evidence inventory

| Member | Task / scope | Evidence artifact | Revision / date | Verified results | Gaps / notes |
|---|---|---|---|---|---|
| Rakib Nur Alam | G14-07 concept/permissions; G14-08 public home, gallery, motion, nav | `docs/design/guest-evidence.md`; `docs/wireframes/permissions.md`; `docs/wireframes/screens.pdf`; `docs/wireframes/screens.html`; `docs/wireframes/concepts/{a,b,c}-{390,1280}.png`; guest screenshots under `docs/design/redesign/` | `f6dbbfe` / `f8b867b` (source-identical to main for guest scope), 2026-12-24 | Missing images: 4/4 SVG fallback at 390 and 1280, 0px overflow. API failure/restore: notices/tournaments warnings, Events nav consistency, recovery pass. Transfer: gzip JS 98,507 B ≤150 KB; CSS 8,469 B ≤30 KB; cold mobile 510,369 B ≤600 KB. Guest anchors/Join/Sign in/Browser Back/member tabs pass at 390 and 1280; 0 console errors. Logo decision recorded. | No network throttling; LCP/INP/CLS and Lighthouse lab not measured; Google Fonts external CSS remains a known deviation flagged to Nahidul. |
| Jafor Abdullah Bin | G14-09 player dashboard/profile; G14-04 SRS and use cases | `docs/course/player-evidence.md`; `docs/course/srs.html`; player screenshots under `docs/course/evidence/player/`; local leader copy `docs/course/private/SRS.pdf` (not committed) | Main evidence: `97d8012` / 2026-12-24; pagination follow-up evidence: `219bd22` on `feat/profile-history-pagination` (local branch, not yet merged to `origin/main` at collection time) | Main evidence reports `npm run check` 219 tests pass; follow-up reports 221 tests pass. Player model 8/8; Player Home SSR 9/9; Profile SSR 6/6 main / 11/11 follow-up; focused combined 23→28; pagination focused 25/25. 8 synthetic states pass, including long name, invited, active referee, returning, provisional, empty season, profile, unavailable data. Responsive/keyboard/reduced motion checks recorded. SRS has FR-PH/FR-PROF traceability. | Upcoming event browser screenshot not captured (hidden in seed; automated tests cover present/absent); browser checks used Playwright Chromium, not physical phone/screen reader. Follow-up pagination branch needs merge/coordination before final integrated count. |
| TM Fahim Faisal | G14-10 supervisor UI/accessibility; G14-03 tournament checks; G14-05 notice checks; D-3/bug log | `docs/course/test-evidence/D-3.md`; `docs/course/test-evidence/bug-log.md`; `docs/course/test-evidence/test-report-inputs.md`; `docs/course/test-report.html`; `docs/course/Test-Report.pdf`; `tests/tournaments.test.ts`; `tests/noticesSearch.test.ts`; `tests/supervisorUi.test.ts`; `tests/a11y.test.ts`; `src/lib/supervisorUi.ts`; `src/components/ConfirmDeleteDialog.tsx`; `src/components/SupervisorTournaments.tsx`; `src/components/NoticesManager.tsx`; `src/App.tsx`; demo rehearsal/slide evidence: `docs/course/evidence/demo/G14-01-rehearsal.md`, `rehearsal-results.json`, `full-rehearsal-results.json`, `slide-speaker-notes.md`, all demo screenshots and `slide8-tournament-tests.txt` | Code commits `0b9d297`, `fc8534a`, `784496d`, `bea06b6`, `c21f0df`, `ad04965`; docs/evidence through `bcee506` | Automated at final audit `bcee506`: tournaments 10/10, notices 6/6, supervisorUi+a11y 16/16; final `npm run check` 232/232 tests + build pass. Real defects logged: BUG-001 stale delete race; BUG-002 route guard; BUG-003 conflict alert persistence; BUG-004 long text overflow; BUG-005 200% zoom overflow — all fixed/verified. | D-3 browser QA D3-01–14 all PASS; all 41 file paths in `docs/design/supervisor-evidence/` captured (33 manifest rows) including failed-save, zoom, reduced motion, keyboard and slow network evidence; Test-Report HTML/PDF verified (11 A4 pages, searchable, no secrets/TBD). |
| Islam Md Nahidul (leader) | G14-02 database/integration; G14-11 shared design/scoring; G14-06 integration/delivery | Existing artifacts only: `docs/RUNBOOK.md`, `docs/api/endpoints.md`, `docs/api/crud.md`, migration `0015_course_foreign_keys.sql`, `TASKS.md` status notes | Migration 0015 applied locally/remotely Dec 23 per TASKS; no dedicated report evidence file found in repo | TASKS notes remote FK check zero violations, fresh schema import 23 tables/11 FKs. Final evidence audit at `bcee506` verified 232/232 tests. | **Pending limitation (not fabricated):** database constraint/gap tests (invalid participant, orphan row, referenced user removal on disposable D1), populated upgrade/deletion review, cascade/`matches.challenge_id`/3NF review, scoring/live/performance integrated verification, final freeze revision/tag and final submission archive. See [`nahidul-checklist.md`](nahidul-checklist.md). |

## Screenshot and artifact counts

- Guest evidence screenshots/pages: six concept PNGs and five captured guest PNGs referenced in `docs/design/guest-evidence.md`, plus wireframes PDF/HTML.
- Player evidence screenshots: 11 PNGs under `docs/course/evidence/player/`.
- Supervisor evidence paths: all 41 file paths in `docs/design/supervisor-evidence/README.md` (33 manifest rows) captured for D3-01–14.
- Documentation files already committed: `docs/course/player-evidence.md`, `docs/course/srs.html`, `docs/design/guest-evidence.md`, `docs/wireframes/permissions.md`, `docs/course/test-evidence/D-3.md`, `docs/course/test-evidence/bug-log.md`.

## Required requests for remaining evidence

### Nahidul (leader) — required before final Test-Report

1. **G14-02 database evidence:** disposable local D1 tests for invalid participant, orphaned historical row and referenced user removal; populated upgrade/deletion behavior; cascade/`matches.challenge_id`/3NF review notes; migration 0015 existing result record.
2. **G14-11 scoring/integration evidence:** final integrated `npm run check` output/count and revision; scoring accuracy/live-update/performance verification; frozen build/tag revision.
3. **Test-Report assembly:** `docs/course/test-report.html` and `docs/course/Test-Report.pdf` are assembled with all real available evidence and clearly labelled pending limitations; leader should review, add any missing database/scoring evidence when available, and run the submission checklist.
4. **Board status handoff:** update `TASKS.md` after review; Fahim's done/remaining list is in [`nahidul-checklist.md`](nahidul-checklist.md).

### Jafor — coordination note

- Evidence is collected from `docs/course/player-evidence.md`. The latest pagination follow-up (`219bd22` / `abd7144`, 221 tests) is on local branch `feat/profile-history-pagination`; merge/coordinate it before final report counts are frozen.

### Rakib — coordination note

- Evidence is collected from `docs/design/guest-evidence.md` and wireframes. No extra artifact requested for Test-Report unless the final integrated revision changes guest assets/transfer sizes.

### Fahim — remaining before Test-Report finalization

- [x] D3-01–14 browser QA executed at `c21f0df` / `ad04965`; all 41 manifest files captured under `docs/design/supervisor-evidence/`; BUG-002 browser retest verified; BUG-004/005 fixed and verified.
- [x] `npm run check` at evidence audit revision `bcee506` (latest code `ad04965`) → lint pass, typecheck pass, 232/232 tests pass + build; update final report revision if further code changes occur.
- [x] `docs/course/test-report.html` + `docs/course/Test-Report.pdf` created and verified (11 A4 pages, searchable, required sections, no secrets/real data/TBD); pending leader items labelled.

## Current Test-Report completeness snapshot

| Submission requirement | Input ready? | Source / gap |
|---|---|---|
| Environment and revision | Partially ready | Environment from player/guest evidence + Fahim runs; final integrated revision/tag pending leader |
| Test plan | Yes | `test-report-inputs.md` section 2 |
| ≥15 functional cases across roles with steps/expected/actual/Pass-Fail | Yes — 21 role/API cases + D3-01–14 browser PASS (35 total) | Guest/player browser evidence + supervisor automated/API + full D3 browser QA at `c21f0df`/`ad04965`; reported in `test-report.html` section 4 |
| ≥5 unit results | Yes | 8 command results; final `npm run check` 232/232 at `bcee506`; report section 5 |
| Valid and invalid API checks | Yes | Tournament/notice API matrix in `test-report-inputs.md`; report section 6 |
| Severity, fix status and regression evidence | Yes | BUG-001 through BUG-005 verified in `bug-log.md` and report section 7 |
| Final `Test-Report.pdf` | Yes — assembled with pending limitations labelled | `docs/course/Test-Report.pdf` (11 A4 pages, searchable, no secrets/TBD); leader reviews and adds any later Nahidul database/scoring evidence before final submission |
