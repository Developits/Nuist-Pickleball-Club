# D-3 Bug Log — Supervisor and Accessibility QA

**Owner:** TM FAHIM FAISAL  
**Scope:** Defects found during G14-10 supervisor/accessibility QA and related G14-03/G14-05 verification.  
**Rules:** Log only real defects observed in code/tests/browser. Never invent an entry. Every `FAIL` in [`D-3.md`](D-3.md) must link to a row here. Each fix gets a regression test where in scope, a commit, and a retest result.

## Severity and status key

| Field | Values |
|---|---|
| Severity | `P0` data loss/security/leak/app unusable · `P1` primary flow broken/data mutation/input loss · `P2` accessibility/narrow-screen/confusing state/recoverable failure · `P3` cosmetic with workaround |
| Status | `Open` · `In progress` · `Fixed` (fix committed) · `Verified` (retested and passed) · `Deferred` · `Won't fix` (reason required) |
| Retest | Revision + date + command/screenshot evidence; never write "looks fine" |

## Columns for the log

| ID | Date / revision | Area | Severity | Steps to reproduce | Expected | Actual | Owner | Status | Fix commit | Retest revision / date | Evidence |
|---|---|---|---|---|---|---|---|---|---|---|---|
| BUG-001 | 2026-12-24 / pre-fix `7d7f31f` (`0b9d297` fix) | Tournaments API / stale delete | P1 | Create draft; open registration in another tab/race between load and batch; call `DELETE /api/supervisor/tournaments/:id`. | `409`; draft remains; categories and audit history preserved. | Delete returned `200`; categories were removed; a `tournament.delete` audit row could be written. | Fahim | Verified | `0b9d297` | `0b9d297` · 2026-12-24 · `node --test tests/tournaments.test.ts` 10/10 pass; `npm run check` pass | `tests/tournaments.test.ts`: `tournaments: stale draft deletion returns 409 and preserves categories and audit`; diff in `functions/lib/tournaments.ts` |
| BUG-002 | 2026-12-24 / pre-fix `fc8534a` | Supervisor route guard (`src/App.tsx`) | P2 | Sign in as player (or remain guest); open `#/supervisor` directly. | Redirect to Home/guest home without rendering supervisor administration. | Route rendered no admin content but left the user on a blank supervisor view with no redirect; role check was only in server handlers. | Fahim | Verified | `784496d` | `6c66a14` · 2026-12-24 · browser D3-01 PASS: guest API 401, player API 403; guest/player direct `#/supervisor` → `#/home`; Back stays non-admin; pageErrors 0; `node --test tests/a11y.test.ts` 8/8 pass; full `npm run check` 229/229 pass | `tests/a11y.test.ts`: `App redirects non-supervisors away from the supervisor view`; `src/App.tsx` activeView guard; D3-01 evidence `docs/design/supervisor-evidence/supervisor-role-player-redirect-390.png`, `supervisor-guest-supervisor-route-390.png`, `d3-01-api-auth.txt` |
| BUG-003 | 2026-12-24 / pre-fix `849e487` | Supervisor tournaments conflict feedback (`SupervisorTournaments.tsx`) | P2 | Trigger a 409 conflict on edit (completed event) or delete (stale status/entries) while watching the page. | Conflict alert stays visible after the tournament list reloads so supervisor understands refusal. | Local/global `setError` was called before `await load()`, and `load()` cleared the error on success — conflict message flashed and vanished. Entry-delete conflict also appended misleading "status changed" wording. | Fahim | Verified | `bea06b6` | `bea06b6` · 2026-12-24 · new regression test `supervisor conflict messages persist after reloading the list`; `node --test tests/a11y.test.ts` 9/9 pass; full `npm run check` 230/230 pass; browser D3-05/D3-06 PASS with persistent conflict alerts | `tests/a11y.test.ts`; `src/components/SupervisorTournaments.tsx`; `docs/design/supervisor-evidence/supervisor-delete-conflict-390.png`, `supervisor-existing-entry-conflict-390.png`, `supervisor-completed-conflict-390.png` |

## Adding a new defect

Copy this block into the table (use the next sequential `BUG-###`):

```markdown
| BUG-003 | <YYYY-MM-DD> / <short SHA> | <view/API> | P0/P1/P2/P3 | <numbered reproducible steps, synthetic data only> | <observable expected behavior> | <observed behavior/status/message> | <member> | Open | — | — | <D-3 case ID + screenshot/log path> |
```

When fixing a defect in scope:

1. Write/adjust a failing test first; record the failure.
2. Implement the smallest fix; update this row with fix commit.
3. Rerun targeted test and `npm run check`; update status to `Verified` only after retest evidence exists.
4. If a browser-only issue is fixed, attach the retest screenshot under `docs/design/supervisor-evidence/` and update the matching D-3 case.
5. Out-of-scope defects: log owner + `Deferred` and notify the owning member; do not edit their files without coordination.

## Current open defects

No open defects. BUG-001, BUG-002 and BUG-003 are Verified; continue logging any real failures from remaining D-3 cases.
