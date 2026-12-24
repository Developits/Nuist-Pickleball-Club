# G14-01 Slide and Speaker-Script Contributions (Fahim)

**For:** ISLAM MD NAHIDUL (@Developits) — PPT assembly owner  
**Prepared by:** TM FAHIM FAISAL (Fahim)  
**Date:** 2026-12-24  
**Rehearsal evidence:** [`G14-01-rehearsal.md`](G14-01-rehearsal.md), [`rehearsal-results.json`](rehearsal-results.json), [`full-rehearsal-results.json`](full-rehearsal-results.json), screenshots in this directory.  
**Revision for screenshots:** supervisor segment `e535e5f`; full flow `c618044`.  
**Status:** Prepared for Nahidul review/assembly; Fahim does not edit `docs/course/Presentation.pptx` directly. Confirm final speaker split and slide fit with Nahidul.

## Suggested slide contributions

### Slide 4 — Real phone screenshots: create/accept/start flow

Use if slide 4 needs a fresh phone capture of the invitation state:

| Asset | Caption / talk point |
|---|---|
| `invitation-390.png` | “Ben Carter signs in on a phone and sees one clear priority: REVIEW INVITATION for Men's Singles against Alex Morgan, with Accept and Decline. This is the agreement gate before a match can start.” |

Optional supporting asset from the same rehearsal: `referee-scoring-390.png` (see slide 5).

### Slide 5 — Scoreboard and ranking

| Asset | Caption / talk point |
|---|---|
| `referee-scoring-390.png` | “Referee Grace records every rally with huge tap targets. The serving panel is highlighted; score is 3–0; Undo rally is available; the scoreboard updates immediately.” |
| `referee-scoring-complete-390.png` | “At game point / completion, the referee submits the result explicitly; the game uses 11 points, win by 2.” |
| `rankings-390.png` | “After submission, the men's singles leaderboard shows updated ratings and records: Alex Morgan #1 1633 (10W–3L, 77%), Ben Carter #2 1542 (6W–5L, 55%).” |

Talk point: tournament results are separate from season ratings; this leaderboard capture is the **everyday** match rating flow.

### Slide 6 — Supervisor tournament and notices screens

Use one desktop or phone pair; recommended phone pair for mobile-first story, desktop pair as backup if room allows.

| Asset | Caption / talk point |
|---|---|
| `supervisor-tournaments-390.png` | “Supervisor phone view: create tournament drafts, search/filter by title/venue/status, edit fields, and delete drafts with a named confirmation.” |
| `supervisor-notices-390.png` | “Supervisor notice manager: publish announcements, pin/unpin, search notices and edit/delete with named confirmation.” |
| `supervisor-tournaments-1280.png` / `supervisor-notices-1280.png` | Desktop equivalents showing the same controls and audit trail. |

Suggested speaker script (about 25–35 seconds):

> “Supervisors organize the event from the same mobile-first app. They can create a tournament draft, search and filter events, edit titles, dates and venue, and delete only empty drafts. For club communication, they publish notices, pin the important ones and edit them later. Every destructive action uses a named confirmation dialog, and the audit log records what changed.”

Speaker handoff to demo (if live): “Let me show the same phone view live in the local fallback.”

### Slide 8 — Verified test evidence and a real issue

Use the BUG-001 story; it has real failing→passing evidence and is easy to explain.

**Slide bullet suggestion**

- Stale draft-delete race found by test: old batch could return `200` and remove categories/audit even when status had changed.
- Fix: guarded atomic delete batch (`0b9d297`); stale deletion returns `409`; categories remain; audit remains clean.
- Retest: `node --test tests/tournaments.test.ts` **10/10 pass**; full `npm run check` **229/229 pass** at `784496d`.

**Speaker script (about 30–40 seconds)**

> “One real issue came from a concurrency edge case. A supervisor could be deleting a draft tournament while another session opened registration. The old delete batch removed categories and wrote an audit row before its guarded tournament delete silently affected zero rows. We reproduced that with a race test: it returned 200 instead of 409. The fix moved the audit insert and tournament delete into one guarded atomic batch, relying on the foreign-key cascade for categories and checking the delete result. The regression test now passes, and the full suite passes 229 tests.”

**Evidence file for appendix/handout:** `slide8-tournament-tests.txt` (focused output). Bug log detail: `docs/course/test-evidence/bug-log.md` BUG-001.

**Do not overclaim:** browser D-3 QA cases (D3-01–D3-14) remain pending; slide 8 should say automated regression/full suite pass, while browser accessibility QA is pending/follow-up.

## Demo rehearsal cues (local fallback)

- Start local full-stack from `README.md` (`npm run build`, local migrations/seed if needed, `npm run pages-dev` or `wrangler pages dev --local`). For the recorded rehearsal, isolated local D1 used `/tmp/opencode/g14-01-state` on port `8799`.
- Synthetic accounts: supervisor `202600000001` / `DemoSuper2026!`; players `202600000101`–`104` / `DemoPlayer2026!`; female players `202600000201`–`204` / `DemoPlayer2026!`.
- Pre-demo check: `curl http://127.0.0.1:8799/api/health` returns `{
  "ok": true
}` (local only).
- Rehearsed sequence:
  1. Sign in as demo supervisor, open `#/supervisor`, show tournaments/notices controls and audit log.
  2. Invitation: sign in as Ben Carter and show `REVIEW INVITATION`, Accept/Decline.
  3. Referee scoring: sign in as Grace Liu, start/accept match, show coin toss/setup and huge scoreboard tap panels plus Undo, submit result.
  4. Spectator/live update: show participant live line (`Live 3–0`) and tournament spectator page updating `Game 1: 0–0 → 1–0` without reload.
  5. Rankings: open Leaderboard after result, show updated ratings/rank.
- Offline/fallback: keep local build available; screenshots in this directory are ready if live network/service fails.

## Review request to Nahidul

- Confirm which screenshots fit slides 6/8 and whether to also use `invitation-390.png`, `referee-scoring-390.png` and `rankings-390.png` on slides 4/5.
- Confirm English speaker-script wording and presenter handoff; Fahim has not edited `Presentation.pptx`.
- Keep captions honest: synthetic local demo data; D-3 browser QA pending; automated suite result 229/229 at `784496d`.
