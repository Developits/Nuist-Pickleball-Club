# TASKS — NUIST Pickleball Platform

Source of truth for product decisions: `PRD.md`. Technical design: `ARCHITECTURE.md`. Working rules: `AGENT.md`.
**Status key:** `Not Started` · `In Progress` · `Blocked` · `Done` · update the Status and check the box when acceptance criteria pass.

---

## Epic 0 — Foundations & repo setup
- [x] **T-001** Confirm proposed stack in `ARCHITECTURE.md` (or record alternative) — *Status: Done (2026-12-10). Confirmed: React+Vite+Tailwind PWA + Cloudflare Pages Functions/D1, httpOnly JWT, SSE+polling; English-only UI; `Asia/Shanghai`; strict `student_id` (12 digits, first 4 a year 1900–2099, e.g. `202353080159`); T-203 rating numbers via propose-for-approval; GitHub+Cloudflare ready. See PRD §11.*
- [x] **T-002** Scaffold new project (mobile-first web app + API + DB), env/secrets template, README — *Depends: T-001* — *Status: Done (2026-12-10). Vite + React 19 + TypeScript + Tailwind v4, PWA manifest shell, Pages Functions probe (`GET /api/health`), D1 database `nuist-pickleball-club` created + `0001_initial.sql` applied local & remote, `.dev.vars.example` (no real secrets), README. Test harness proof: pure `studentId` helper + Node built-in tests (full registration is T-101). `npm run check` (lint + typecheck + tests + build) green; local `wrangler pages dev` health probe OK.*
- [x] **T-003** CI pipeline: lint + tests + build on every PR; deploy requires green build — *Depends: T-002* — *Status: Done (2026-12-10). `.github/workflows/ci.yml`: check job (Node 22, `npm ci`, `npm run check`, uploads `dist` artifact) on PRs + pushes to main; deploy job `needs: check`, push-to-main only, deploys that exact artifact via Wrangler to Pages project `nuist-pickleball-club`, auto-skips with a warning until `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID` secrets are set (owner action, see README). Verified by the CI run on this PR and the post-merge main run.*
- [x] **T-004** Bootstrap script/seed: create first Supervisor account (never via public signup) — *Depends: T-002* — *Status: Done (2026-12-10). Script (`scripts/bootstrap-supervisor.ts`, env-only inputs, bcrypt cost 12, refuses if a supervisor already exists) + `users` schema (`migrations/0002_create_users.sql`) landed and proven against local D1; remote migration applied; owner ran `npm run bootstrap:remote` in their own terminal — verified remotely: exactly one active supervisor (bcrypt `$2b$`, 60-char hash). Sign-in itself lands with T-101/T-102.*

## Epic 1 — Accounts, roles & public shell
- [x] **T-101** Registration (instant): unique `student_id`, name, gender, password (hashed) — *Depends: T-002* — *Status: Done (2026-12-10). `POST /api/auth/register` (`functions/api/auth/register.ts`) on the T-004 `users` schema: strict validation (12-digit year `student_id`, name 1–100, gender `male|female`, password 8–72, unknown fields incl. `role` rejected), bcrypt cost 10 in-Worker, prepared INSERT with role/status fixed server-side, UNIQUE → generic 409, 201 returns the player without any hash. Tests: fake-D1 unit/integration in CI + local workerd/local-D1 proof (201/409/400). No auto-login (T-102), UI form with T-105 shell, rate limiting deferred to T-802.*
- [x] **T-102** Login/logout with `httpOnly; Secure; SameSite` cookie; fail-closed JWT secret (≥32 chars enforced at startup) — *Depends: T-101* — *Status: Done (2026-12-10). `POST /api/auth/login` + `POST /api/auth/logout`; HS256 JWT via `jose` (`functions/lib/session.ts`: sign/verify/cookie parse, 7-day expiry), `session` cookie `HttpOnly; Secure; SameSite=Lax; Path=/`. Secret required (≥32 chars) before any DB work — no fallback anywhere; missing/short → generic 500. Unknown/wrong/banned → identical generic 401 (dummy-hash compare for unknown users). Tests: session primitives (round-trip/tamper/wrong-secret/expiry) + handler tests (fake D1) + local workerd register→login→logout proof. Production Pages `JWT_SECRET` set by piping a generated value into Wrangler; prod unknown-user login verified 401 (not 500). DB-rechecked guards are T-103; rate limiting T-802.*
- [x] **T-103** Role guards: Supervisor-only endpoints re-verify role/status against DB per request — *Depends: T-102* — *Status: Done (2026-12-10). `functions/lib/authGuard.ts`: `requireAuthenticatedUser` / `requireSupervisor` verify the JWT then re-read the user from D1 every request (token role claim never trusted); 401 = no/invalid/deleted session, 403 = banned or wrong role, 500 = fail-closed secret. First consumer: `GET /api/me`. Tests: guard matrix incl. stale-claim denial, fresh-promotion allowance, banned/deleted/expired, secret gate (fake D1) + local workerd proof (DB promotion/ban reflected instantly on the same token). Supervisor endpoints themselves land in T-104 on top of this guard.*
- [x] **T-104** Supervisor user management: list/search, ban/unban, remove, promote to Supervisor — *Depends: T-103* — *Status: Done (2026-12-10). `GET /api/supervisor/users` (search/limit/offset, summaries only) + `POST .../users/{ban|unban|remove|promote}` (`functions/lib/supervisorUsers.ts`), all gated by `requireSupervisor` with DB-rechecked role/status. Guardrails: no self-ban/remove, supervisors cannot be removed, banned accounts cannot be promoted (409), ban/unban/promote idempotent. Minimal `audit_log` (`migrations/0003`) written atomically with each real change (snapshots survive removal); full audit coverage expansion remains T-801. Tests: handler matrix with fake D1 incl. batch/audit assertions + local workerd E2E (list/ban/unban/promote/remove + audit rows). No demote endpoint in V1 (PRD §10 open item).* 
- [x] **T-105** Public shell/layout + guest home (live/upcoming tournaments, leaderboard highlights, recent results) — *Depends: T-002* — *Status: Done (2026-12-10). Shell (`src/App.tsx`): sticky header with session-aware account actions (restores session via `GET /api/me`, sign-out), guest home with hero + Tournaments/Season leaderboard/Recent results sections as honest empty states (real data wires in with Epics 2/4/5; no fake rows) + how-it-works. Registration and login forms (`src/components/AuthForms.tsx` + `src/api.ts` client, same-origin credentials): register → success notice → login prefilled → signed-in home/header; server errors surfaced verbatim. View-state navigation (no router dep yet). Tests: API-client unit tests with fake fetch; local pages-dev in-browser proof (register→login→signed-in→sign-out). Full a11y pass T-903, real-phone pass T-902.*

## Epic 2 — Seasons, categories & rating engine
- [x] **T-201** Season model: Sep 1–Feb / Mar 1–Aug 31 periods, current-season resolution, archive snapshot at rollover — *Depends: T-002* — *Status: Done (2026-12-11). Migration `0004`: `seasons` (unique starts_on/label, partial unique index = exactly one current), `ratings` (unique user/season/category, provisional 1500 default — engine supplies approved baseline explicitly in T-203), `season_archive`. Pure logic `src/lib/season.ts` (Asia/Shanghai boundaries, leap-Feb, labels `YYYY–YYYY Fall` / `YYYY Spring`, next/prev). `resolveCurrentSeason()` (`functions/lib/seasons.ts`): lazy-init current row; rollover in ONE batch (clear flag → idempotent archive INSERT..SELECT..ON CONFLICT DO NOTHING → activate new) returning archived count. T-203 note: resolve the season at result-application time so boundary-crossing submissions land in the season current at application; rollover then happens on first write of the new season. Tests: period/boundary units + fake-D1 resolve/rollover units + real local D1 migration & archive-idempotency proof (test rows cleaned). Rollover job itself is T-804; profile archive views are T-402.*
- [x] **T-202** Category derivation from format + genders (MS/WS/MD/WD/XD), eligibility validation — *Depends: T-101* — *Status: Done (2026-12-11). Pure `src/lib/category.ts`: `deriveCategory` (singles→MS/WS, doubles→MD/WD/XD team-composition based; opponents must form the same category; exact team sizes; duplicate player ids rejected; malformed genders/formats rejected without throwing), `categoryForTeam`, `CATEGORIES`/`CATEGORY_LABELS`/`CATEGORY_FORMAT`, `isCategory`, and `isGenderAllowedInCategory` matrix (MS/MD male, WS/WD female, XD both). Exhaustively unit-tested. Consumers: T-301 challenge creation, T-503 tournament registration, T-203 engine category scoping.*
- [x] **T-203** Elo-style rating engine (per player per category): expectation-based updates, doubles = individual updates from pair expectation, equal fresh baseline per season; unit-tested with worked examples — *Depends: T-201, T-202* · *Resolves PRD §10 formula items* — *Status: Done (2026-12-11), numbers owner-approved with worked examples: `E=1/(1+10^(−Δ/400))`, delta `K·(score−E)`, **K=32 fixed, no margin, doubles pair-average** (same team delta per player); baseline 1500 **provisional** (owner unanswered) as `RATING_BASELINE`. Pure `src/lib/rating.ts` (`expectedScore`, `computeRatingUpdates` with category/team-size/distinct/finite validation) + worked-example tests (equal ±16, upset +24.31, favourite +7.69, doubles individual deltas, zero-sum). Decisions logged in PRD §10/§11 + ARCHITECTURE §8. DB application is T-205.*
- [ ] **T-204** Provisional rule: <5 matches in category/season ⇒ unranked/provisional — *Depends: T-203*
- [ ] **T-205** Transactional, idempotent result application: one submitted result updates ratings+stats exactly once — *Depends: T-203*

## Epic 3 — Everyday challenges (Use Case A)
- [ ] **T-301** Challenge creation: format → partner/opponents → referee pick or "I'll referee"; category auto-derived; active-challenge limit enforced — *Depends: T-202*
- [ ] **T-302** Notifications (in-app, realtime): challenge sent/accepted/declined/expired/started/result — *Depends: T-301*
- [ ] **T-303** Acceptance gate: match cannot start until all players + referee accept; decline cancels; 3-day expiry job — *Depends: T-301, T-302*
- [ ] **T-304** Referee match page: Start button (referee only, after all accepts), end-of-game score entry + submit, ~10-min typo-correction window, then lock — *Depends: T-303*
- [ ] **T-305** Result → ratings/stats/leaderboard update via T-205; match appears in histories — *Depends: T-203, T-304*
- [ ] **T-306** Supervisor void: void any everyday result for fraud/wrong players with mandatory reason + audit log entry — *Depends: T-103, T-304*

## Epic 4 — Leaderboards & profiles (public)
- [ ] **T-401** Public leaderboard: season × category tabs, rating/rank/matches/W-L/win-rate, provisional section — *Depends: T-204, T-205*
- [ ] **T-402** Public player profile: per-category current-season cards, archived past seasons, match history, tournament trophies — *Depends: T-401*
- [ ] **T-403** Player home (logged in): pending accepts + active/next matches first, own rank cards, recent results — *Depends: T-303, T-402*

## Epic 5 — Tournaments: setup & registration (Use Case B)
- [ ] **T-501** Supervisor tournament creation: title/dates/announcement, categories enabled, max-entries-per-student, per-category cap + deadline, courts (default 3), slot durations — *Depends: T-103*
- [ ] **T-502** Public tournament page (no login): announcement, categories, registration status — *Depends: T-501, T-105*
- [ ] **T-503** Tournament registration: account required; one entry per student per category (`student_id` unique); doubles partner named without acceptance + notification-only + partner withdraw; gender/max-entries/cap/deadline validation — *Depends: T-501, T-502*
- [ ] **T-504** Supervisor registrations view: entries per category, duplicate/eligibility flags, manual removal before draw — *Depends: T-503*

## Epic 6 — Draw, schedule & referee assignment
- [ ] **T-601** Random draw generator: pure random placement, correct byes for non-power-of-2 entry counts, deterministic-seed testability — *Depends: T-504*
- [ ] **T-602** Draw preview + Publish (locks draw, notifies participants; void-with-reason only, before matches start) — *Depends: T-601*
- [ ] **T-603** Auto-scheduler: fixtures → court + estimated start across 3 courts; one-game ≈20m / best-of-3 ≈60m slots (adjustable); later-round estimates recalculate as winners known — *Depends: T-602*
- [ ] **T-604** Referee roster: supervisor adds/removes referee students before start; mid-event substitutes allowed — *Depends: T-501*
- [ ] **T-605** System referee assignment: exactly 1 roster referee per fixture, balanced load, avoid simultaneous playing/refereeing conflicts; supervisor override recorded — *Depends: T-603, T-604*

## Epic 7 — Tournament live scoring & broadcast
- [ ] **T-701** Side-out scoring state machine (traditional): server/second-server tracking for singles+doubles, game to 11 win-by-2, best-of-3 for final/3rd-place; exhaustively unit-tested — *Depends: T-002* · *Resolves PRD §10 scoring-state details*
- [ ] **T-702** Referee live-scoring UI: one-thumb rally-winner tap, Undo last point, game auto-lock at win-by-2, proceed states — *Depends: T-701, T-605*
- [ ] **T-703** Match lifecycle: scheduled → started (referee) → live → completed; walkover (referee-decided grace) and double-walkover ⇒ bye + supervisor notified — *Depends: T-702*
- [ ] **T-704** Public live broadcast page: per-court scoreboard (live score, games, status), realtime updates, final bracket/results — *Depends: T-703*
- [ ] **T-705** Tournament completion: champion/runner-up/3rd-place per category → trophies on tournament page + player profiles; verify **zero** season-rating impact — *Depends: T-704*

## Epic 8 — Supervisor operations & hardening
- [ ] **T-801** Audit log: voids, draw publish/void, referee overrides, bans/promotions, walkovers — *Depends: T-103*
- [ ] **T-802** Rate limiting on auth + all mutating endpoints; security headers; fail-closed secrets — *Depends: T-102*
- [ ] **T-803** Realtime transport: authenticated live updates + public broadcast feed, with polling fallback — *Depends: T-302*
- [ ] **T-804** Season rollover job: freeze/archive standings, fresh baselines, profile archive entries — *Depends: T-201*

## Epic 9 — QA & release
- [ ] **T-901** Test suite: rating math, scoring state machine, challenge lifecycle, draw/schedule, permission matrix — *Runs throughout*
- [ ] **T-902** Mobile courtside test pass (real phones, big-button scoring, poor-network behaviour) — *Depends: T-702*
- [ ] **T-903** Accessibility pass: labels, focus, ARIA live regions for scores/banners, reduced-motion — *Depends: T-105*
- [ ] **T-904** Launch checklist: first supervisor created, season initialized, supervisor runbook (create tournament → referee list → draw → publish) — *Depends: T-004, T-705, T-804*

## Suggested build order
`0 → 1 → 2 → 3 → 4` (everyday loop usable end-to-end) `→ 5 → 6 → 7` (tournaments) `→ 8 → 9`. Epics 8–9 hardening runs in parallel, not last.
