# ARCHITECTURE — NUIST Pickleball Platform

## Round 5 — responsive UI and delivery constraints

**Status:** Design approved; implementation and measurements pending. See [DESIGN.md](DESIGN.md) for interaction rules and [TASKS.md](TASKS.md) for owners.

### Component boundaries

- `src/App.tsx` owns routing, access-aware navigation and session state. Rakib coordinates responsive changes with Nahidul. Preserve authorized deep links, Back and keyboard focus. Keep the guest header separate from the five member tabs.
- `src/components/PublicHome.tsx` composes the hero, club facts, current highlights, gallery and court information. Use `/api/notices` and `/api/public/tournaments` for public information. Do not fetch private player data to calculate public counts. Show verified static facts until approved public totals exist.
- `src/components/Logo.tsx` supplies responsive mark variants. `src/index.css` holds shared palette, typography, focus and reduced-motion rules. Keep gallery styles and pointer events local to guest surfaces.
- `src/components/PlayerHome.tsx` prioritizes existing challenges, invitations and personal category data. Share active challenge results with badge consumers where possible. Avoid fetching every player's profile or polling hidden cards. Use only verified history for trends; show a textual summary when history is missing. `Profile.tsx` owns detailed records.

### Image and interaction delivery

1. Keep original photographs outside the public build. Record permission, credit, caption, alt text and focal point. Strip EXIF metadata and export responsive AVIF/WebP variants with a compatible fallback. Reserve dimensions to prevent layout shift.
2. Prioritize only the first hero image. Lazy-load below-fold thumbnails and request full-size gallery images on demand. Serve local font subsets with system fallbacks. Avoid video backgrounds, embedded maps, large animation packages and whole icon sets.
3. Use native scroll snapping with explicit controls, CSS transforms and opacity, lightweight SVG paths and one-time viewport reveals. Limit fine-pointer effects to the visible hero and schedule at most one update per animation frame. Stop on page hide, pointer exit or unmount. Do not capture scrolling gestures or record pointer positions.
4. Honor reduced motion by displaying final states immediately. The native cursor, keyboard actions and readable text remain available without animation. Keep guest effects out of scoring and authentication.

### Acceptance targets, not measured results

| Metric | Target |
|---|---|
| Initial compressed JavaScript / CSS | ≤150 KB / ≤30 KB |
| First hero image, mobile / desktop | ≤200 KB / ≤350 KB |
| Gallery thumbnail | ≤60 KB each |
| Cold mobile initial transfer including fonts, images and API responses | ≤600 KB |
| LCP / INP / CLS | ≤2.5s / ≤200ms / ≤0.1 |
| Mobile Lighthouse performance / accessibility | ≥90 / ≥95 |

Record the build revision, viewport, network profile, cold-cache transfer and median of three mobile lab runs. Capture phone and 1280px desktop evidence. Report field INP separately when available; a lab score cannot establish it. Test missing images, failed API responses, offline recovery, long names, keyboard-only operation and reduced motion. Defer optional effects before compromising login or scoring.

## Group 14 release design — 2026-12-23

The [product decisions](PRD.md) and [release checklist](TASKS.md) distinguish requirements from deployed behavior.

```mermaid
flowchart TD
  UI["Presentation: React SPA on phones and computers"] -->|HTTPS JSON and session cookie| API["Application: Cloudflare Pages Functions"]
  API -->|Authorized live events via SSE| UI
  API -->|Prepared SQL and atomic batches| DB["Data: D1 / SQLite"]
```

Keep the SPA and API logically separate in the same deployment. Check session, current role, ownership and lifecycle on the server for every mutation. Recheck the expected state at write time. Commit dependent rows, notifications and audit events consistently. Reject stale edits with 409. Exclude student numbers from member-facing responses for other players.

For the course migration, check existing rows before adding constraints. Preserve historical references and independent audit snapshots. Verify constraints on both a fresh database and a populated local upgrade. Record the final schema and actual relationships in D-2.

For later offline scoring, persist each pending event in IndexedDB before acknowledging local storage. Scope queues by account and match, replay in order with stable operation IDs and recheck authority on reconnect. Stop on conflicts, show the official score alongside pending events and require reconciliation before finalization. Never replay another account's queue. Test reload, duplicate delivery, reassignment and storage failure before advertising offline durability.

**Status:** Confirmed in **T-001** (2026-12-10). Product rules live in `PRD.md`; this document covers *how* we build it, not *what*.

## 1. Principles

1. **Mobile-first web app** — students courtside on phones; supervisor on phone or desktop. One responsive codebase, installable PWA.
2. **Referee-entered data is append-only where it matters** — tournament rally events, audit log, archived seasons. Corrections are new events, never silent overwrites.
3. **One match core, two entry points** — everyday challenges and tournament fixtures share the match/scoring/rating concepts but stay separate records (tournament results never touch ratings).
4. **Fail-closed security** — secrets validated at startup; role/status rechecked against the DB for sensitive actions; prepared statements everywhere; unique constraints backstop races.
5. **Test the math** — rating engine and side-out scoring state machine are pure, unit-tested functions before any UI is wired to them.

## 2. Confirmed stack (T-001, 2026-12-10)

| Layer | Choice | Why |
|---|---|---|
| Frontend | React + Vite + Tailwind, mobile-first PWA | Fast courtside UX, offline shell, big tap targets |
| API | Cloudflare Pages Functions (same repo/deploy) | No separate server; D1 binding native |
| Database | Cloudflare D1 (SQLite) | Single-student-community scale; transactions/batch; unique indexes |
| Auth | JWT in `httpOnly; Secure; SameSite` cookie (WebCrypto HMAC), DB role/status recheck for sensitive routes | Fixes old project's localStorage + stale-claim lessons |
| Realtime | SSE for logged-in updates + public broadcast feed, polling fallback | Live scores/leaderboards/notifications without websockets infra |
| Tests | Node built-in test runner (unit + API), real-SQLite integration for schema/migrations | Rating/scoring logic must be provable |

*Confirmed in T-001 (2026-12-10), owner-approved.* Changing stack requires a new entry in the `PRD.md` §11 Decision Log first — do not silently diverge.

## 3. Domain model (entities)

- **User** — `student_id` UNIQUE (exactly 12 digits, first 4 a year `1900–2099`, e.g. `202353080159`), name, gender (`male|female`), password hash, role (`player|supervisor`), status (active/banned), timestamps.
- **Season** — start/end dates; exactly one `current`. Ratings/stats are always scoped by season.
- **Category** — enum: `mens_singles, womens_singles, mens_doubles, womens_doubles, mixed_doubles`.
- **Rating** — (user, season, category) → rating value, matches, wins, losses. Frozen copies become **SeasonArchive** rows at rollover (profile-visible).
- **Challenge** — creator, format/category, status (`pending|accepted|declined|expired|started|completed|voided`), expires_at, created_by_referee flag.
- **Match** (everyday) — challenge link, category, participants (team1/team2), referee_id, status, submitted score(s), correction deadline, void info.
- **MatchParticipant** — user, team, seeding order. Everyday matches and tournament fixtures both resolve to participant sets.
- **RatingAdjustment** — immutable record of every rating change (match id, before/after, expected score) — enables audit/recompute.
- **Notification** — user, type, payload refs, read_at. In-app only (V1).
- **Tournament** — title, dates, announcement/venue, status (`draft|registration_open|closed|drawn|published|live|completed|cancelled`), courts count, slot durations, created_by supervisor.
- **TournamentCategory** — tournament × category: enabled, entry cap, deadline, max_entries_per_student (tournament-level), status.
- **TournamentEntry** — tournament, category, registrant, partner (nullable, notification-only), `student_id` uniqueness per (tournament, category) for both slots.
- **Fixture** — tournament match: bracket round/position, participants (or placeholders → advancing winners), court, estimated_start, status (`scheduled|live|completed|walkover|double_walkover`), format (one-game | best-of-3), winner.
- **RefereeRoster** — tournament × user (supervisor-curated list).
- **RefereeAssignment** — fixture × referee, source (`system|override`), assigned_by.
- **RallyEvent** (tournaments only) — fixture, game no., sequence, rally winner team, resulting score state snapshot. Append-only; **Undo = compensating event**, never delete. Everyday matches store only final game score (no rally events).
- **GameRecord** — fixture/match, game no., final score(s), winner. Tournament games derive from rally events; everyday games are referee-entered.
- **AuditLog** — actor, action, target, reason, timestamp (voids, draw events, overrides, bans, promotions, walkovers).
- **Settings** — season dates, slot durations, correction window, active-challenge limit, rating baseline/K (all supervisor/system configurable, versioned with rating engine changes).

**Key constraints:** unique `student_id`; unique entry per (tournament, category, student) counting partner slot; unique active rating per (user, season, category); fixture has ≤1 active referee assignment; completed match rating application is idempotent via `RatingAdjustment` uniqueness on match id.

## 4. Core engines

### 4.1 Rating engine (pure function + transactional apply)
- Input: category ratings of all participants, result (winner team, game scores).
- Singles: expected score from rating difference. Doubles: pair-average expectation per team; each player updated individually in their category.
- Output: per-player delta; applied in one DB transaction with `RatingAdjustment` rows. Re-running submission is a no-op (idempotency key).
- Baseline equal for all at season start; provisional flag derived from matches-played < 5. Formula/K/margin policy finalized under T-203 with worked examples reviewed before release.

### 4.2 Side-out scoring state machine (pure function)
- Traditional scoring: only serving team scores; doubles first/second server progression; singles server switch on side-out.
- State: serving team, server no./player, scores, game/match winner detection (≥11, lead ≥2; best-of-3 → first to 2 games).
- Referee taps rally winner only; machine computes points. Undo replays/compensates from rally-event log. Exhaustive unit tests (T-701) are the gate — this is the riskiest logic in the system.

### 4.3 Scheduling & referee assignment
- Scheduler: topological rounds down the bracket; assign matches to earliest free court ≥ dependencies-ready time, slot = duration + changeover from settings. Later rounds show estimates that recompute on each result.
- Referee assignment: from tournament roster, exclude refs playing/refereeing overlapping fixtures, balance counts, deterministic tie-breaks; supervisor override writes `RefereeAssignment(source=override)`.

### 4.4 Draw
- Pure random permutation of entries into bracket slots (Fisher–Yates with recorded seed for auditability), standard bracket seeding layout so byes distribute correctly, winners advance by position. Publish = lock row + notifications + audit entry.

## 5. API surface (shape, not final routes)

Public (no auth): `GET leaderboard`, `GET players/:id/profile`, `GET seasons archive`, `GET tournaments`, `GET tournaments/:id` (+fixtures/bracket), `GET tournaments/:id/live`.
Player: `POST auth/register|login|logout`, `GET me`, `POST challenges`, `POST challenges/:id/accept|decline`, `POST matches/:id/start`, `POST matches/:id/score`, `GET notifications`, `POST notifications/read`, `POST tournaments/:id/register`.
Referee (assigned match only): `POST fixtures/:id/start`, `POST fixtures/:id/rally`, `POST fixtures/:id/undo`, `POST fixtures/:id/walkover`.
Supervisor: tournament CRUD + publish-draw + schedule-generate, roster CRUD, assignment override, user management, match void, settings/season rollover.
Realtime: `GET events` (authed SSE: notifications + my matches), `GET tournaments/:id/live-events` (public SSE broadcast, public data only).

## 6. Security baseline (non-negotiable, from the old project's audit)

Fail-closed secrets (startup length/format check, no fallback string) · `httpOnly` cookies, DB role/status recheck on sensitive routes · bcrypt(cost≥10) · rate limits on auth + all mutations · prepared statements only · security headers + `Cache-Control: no-store` on authed responses · audit log on all privileged/destructive actions · `.dev.vars`/secrets never committed; `.wrangler` never tracked.

## 7. Testing strategy

Unit: rating engine, scoring state machine, draw/byes, scheduler, category derivation. Integration: real SQLite schema + migrations (fresh DB **and** upgrade path), challenge lifecycle, registration uniqueness. API/E2E: permission matrix per role, idempotent submission, walkover flows. Manual: courtside phone pass (T-902) before tournament features are called done.

## 8. Open architecture decisions (resolve in linked tasks)

| Decision | Task |
|---|---|
| Final stack confirmation | T-001 — **Confirmed 2026-12-10** (see §2) |
| Elo formula details (K, baseline, margin, doubles pair math) | T-203 — **Resolved 2026-12-11:** K=32, no margin, pair-average doubles (owner-approved); baseline 1500 (`RATING_BASELINE`, owner-confirmed 2026-12-11) |
| Side-out state-machine edge cases (server corrections mid-game) | T-701 |
| SSE vs polling cadence for public broadcast under load | T-803 |
| Active-challenge limit + correction window defaults (Settings) | T-301/T-304 |
