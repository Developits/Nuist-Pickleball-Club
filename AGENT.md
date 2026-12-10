# AGENT — How to work on this project

Instructions for any human or AI agent picking up work here. Read in order: **`PRD.md` → `TASKS.md` → `ARCHITECTURE.md` → this file.**

## 1. Golden rules

1. **PRD is the product truth.** If a conflict arises between code, tasks, and `PRD.md`, stop and fix the docs first — never silently diverge.
2. **Decisions are logged, not remembered.** Anything the owner confirms goes into the PRD Decision Log (`PRD.md §11`) and the relevant task. Mark unconfirmed ideas as *suggestions*, never as decisions.
3. **Least-click, mobile-first.** Every flow is judged from a student's phone, courtside, one-handed. Referee scoring = huge tap targets.
4. **Fairness beats features.** If a shortcut would let results be faked, ratings gamed, or a referee double-booked, it doesn't ship.
5. **No scope creep.** V1 exclusions are listed in `PRD.md §2`. New ideas → new task in `TASKS.md`, discussed before building.
6. **Surface confusion early.** Ambiguous requirement → ask the owner (options + recommendation) instead of guessing.

## 2. Task workflow

1. Pick the next `Not Started` task in `TASKS.md` whose dependencies are `Done` (suggested build order is at the bottom of `TASKS.md`).
2. Set it `In Progress`. State assumptions explicitly before coding if anything is unclear.
3. Implement the smallest thing that satisfies the task's acceptance criteria — match existing patterns, touch nothing unrelated.
4. Verify: run the task's tests + `npm run check` (lint + tests + build) — all must pass. For rating/scoring logic, add the worked-example tests from `ARCHITECTURE.md §4`, not just happy paths.
5. Mark `Done`, update `TASKS.md` status, and note anything the next task needs to know (in the task entry or PR description).
6. Commit in small, conventional commits (`feat:`, `fix:`, `docs:`, `test:`). Never commit secrets, `.dev.vars`, `dist/`, `.wrangler/`, or local DB files.

## 3. Definition of done

- [ ] Acceptance criteria in the task/PRD pass, including edge cases (expiry, decline, duplicate registration, double walkover, provisional ranking)
- [ ] Tests added/updated; `npm run check` green
- [ ] Permissions checked server-side (UI hiding is never the only guard)
- [ ] Docs updated if behaviour, rules, or decisions changed
- [ ] No debug logging of tokens/scores payloads beyond structured error logs; no raw DB errors returned to clients

## 4. Security checklist (from the previous project's audit — do not relearn these)

- Fail-closed secrets: app refuses to boot with a missing/short `JWT_SECRET`; **no hardcoded fallback secret anywhere**
- Tokens only in `httpOnly; Secure; SameSite` cookies; sensitive routes recheck role/status in DB (no stale-claim trust)
- Rate-limit auth + every mutating endpoint; prepared statements only; unique constraints backstop check-then-act races
- Every privileged/destructive action (void, ban, draw publish, referee override) writes an `AuditLog` row with actor + reason
- Passwords bcrypt-hashed; no password/hash ever selected into a response

## 5. Working agreements

- **Docs before code** for any behaviour change: update `PRD.md` (decision log) + `TASKS.md` first, then build.
- **One task = one PR-sized change.** If a task explodes, split it in `TASKS.md` and say so.
- **Ask, don't assume** — especially on: rating formula numbers, scoring-rule edge cases, anything affecting fairness.
- **Report honestly:** if tests fail or a requirement is impossible as written, say so with evidence; don't paper over it.
- Keep responses short and factual; reference `file:line` when pointing at code.

## 6. Current status (update this section as work proceeds)

- **Phase:** Epic 3 complete — T-301 challenge creation (active-limit default 5, provisional), T-302 notifications, T-303 acceptance gate + lazy expiry, T-304 match start/score/correction, T-305 ratings wiring, and T-306 supervisor void done 2026-12-11, including Challenges/Notifications UI. (Epic 8/9 hardening — rate limiting T-802, SSE transport T-803 — still outstanding by design.)
- **Next step:** Epic 4 — T-401 public leaderboard (uses T-204 ordering), T-402 profiles/archives, T-403 player home; confirm provisional 1500 baseline before real rated play accumulates.
- **Build order:** See bottom of `TASKS.md` (everyday loop first: Epics 0–4; tournaments: Epics 5–7; hardening/QA throughout).
