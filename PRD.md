# PRD — NUIST Pickleball Platform

**Status:** Group 14 approved the following release scope on 2026-12-23. Earlier sections describe the original baseline. These decisions supersede conflicts. Implementation and verification are tracked in [TASKS.md](TASKS.md).

### Decision log — 2026-12-23

**Round 5 — approved experience, pending implementation.** These decisions supersede earlier visual proposals. Compare three compositions before selecting the final layout. See [DESIGN.md](DESIGN.md) and G14-07 through G14-11 in [TASKS.md](TASKS.md).

- **Guest journey:** Show the NUIST Pickleball Club identity and “YOUR CAMPUS. YOUR COURT.” Give visitors direct access to Join NPC, Sign in, real club photos, relevant events and public court information. A first-time visitor must be able to learn where to play without registering.
- **Content integrity:** Hide absent collections and use verified facts for a quiet club day. Distinguish failed requests from empty data. Never show invented counts, stock images presented as NUIST or “Coming soon” gallery tiles. State that public courts are first come, first served.
- **Interaction:** Manual gallery browsing works with touch, mouse and keyboard. Decorative motion must never interrupt reading, scrolling, signing in or scoring. Keep text on essential actions and all five mobile tabs.
- **Player home:** Prioritize referee duties, then invitations, then starting a challenge. Show selected-category performance, up to five recent results and the next relevant event when available. Provide first-match guidance for new members. Keep full histories, standings and event lists on their dedicated pages.
- **Release sequence:** Verify the site, freeze the demonstration revision, then capture screenshots and prepare slides and script. One presenter introduces NPC and demonstrates the running website. Keep unfinished enhancements out of the demonstration claims.

- **Course release:** Keep NPC as a custom project for real NUIST use. Retain React, Pages Functions and D1. Prioritize three complete CRUD workflows, enforced relational integrity, mobile usability, desktop parity and evidence for the course. The [submission brief](docs/course/submission.md) governs dates and deliverables.
- **Challenges:** Only the creator may edit an unexpired pending or accepted challenge before start. Revalidate eligibility, notify removed participants, reset approvals on material changes, reinvite everyone required and prevent start until unanimous approval. Only the creator may delete a pending challenge. Preserve an audit event. Never delete a started match through this workflow.
- **Tournaments:** Supervisors may fully edit or delete empty drafts. Limit open/closed registration changes to safe descriptive fields. Restrict published changes to corrections that preserve the draw. Record emergency live corrections. Completed events are immutable. Supervisors can edit and delete notices.
- **Access:** Keep immediate student signup. Protect full student IDs in APIs and screens; only the owner and authorized supervisors may see them. Preserve member-only rankings, profiles, histories and full tournament views. Referee remains a match assignment. Keep neutral referees and tournament results separate from season ratings.
- **Next release:** English default with Simplified Chinese, light/dark/system themes, installable mobile experience, persistent offline scoring, profile photos and rating history, optional supervisor verification, friends and invitations, round robin and group stages. Find a Game collects requests and organizer approvals before a separate official challenge with a neutral referee and fresh consent.
- **Public courts:** First come, first served. Availability reports expire after 15 minutes. Never offer bookings, priority or guaranteed access. No direct messaging or activity feed in this release.

### Original project baseline

**Date:** 2026-12-10
**Type:** New project (greenfield). The previous court-queue project is discarded; nothing from it carries over unless explicitly listed here.

---

## 1. Summary

A mobile-first website for all students of NUIST to play pickleball, record everyday matches, and climb public season rankings — plus supervisor-run tournaments with registration, random draw, auto-scheduling, assigned referees, and live broadcast scoring.

Two **separate** use cases:

| | A. Everyday Challenges | B. Tournaments |
|---|---|---|
| Who starts it | Any student (or a referee) | Supervisor only |
| Referee | Chosen by creator, or creator is referee | From supervisor's referee list, system-assigned per match |
| Scoring entry | Score entered at end of game | Point-by-point live, traditional side-out scoring |
| Effect on ranking | Updates season Elo rating + stats | **None** — separate records/trophies only |
| Scheduling | None — played when all are present | Auto-generated across 3 courts |

## 2. Goals / Non-goals

**Goals**
- Let any NUIST student register instantly and play/record matches the same day.
- Make rankings fair (opponent-strength-aware) and tamper-resistant (neutral referee, consent before start).
- Give every student a personal record: rating per category, W/L, win-rate, history, trophies.
- Let supervisors run a complete tournament (announce → register → draw → schedule → live scores → champion) with minimal manual work.
- Public hype: a public home page (club/court info, notices, gallery, past tournaments, and tournament teasers) visible without an account; leaderboards, profiles, and live tournament pages are for signed-in members (amended 2026-12-11, DESIGN.md §9).

**Non-goals (V1)**
- No court booking for everyday games; no scheduled times for challenges.
- No QR presence check-in, court sessions, or auto-assign queue (old project concepts).
- No overall/all-format ranking. No native iOS/Android apps. No email/SMS/push notifications.
- No payments/fees/prizes management.
- Tournament results do **not** affect season ratings.
- Formats beyond single-elimination (double-elimination, round robin, pool play) are future work.

## 3. Users & Roles

| Role | Who | Powers |
|---|---|---|
| **Guest (public)** | Anyone, no account | View the public home (about the courts/club, notices, gallery, past tournaments, upcoming-tournament teasers). Leaderboards, profiles, archives, and full tournament pages require sign-in (amended 2026-12-11) |
| **Player** | Registered NUIST student | Create/accept challenges, referee everyday matches when chosen, register for tournaments, view own stats/notifications |
| **Referee** *(task, not a role)* | Any registered student assigned to a specific match | Start match, control pace/no-show grace (tournaments), enter scores point-by-point (tournaments) or final score (everyday). Final authority on the result. |
| **Supervisor** *(top role)* | Appointed by setup/promotion from another supervisor | Everything: create/publish tournaments, set categories/entry rules, manage referee list + assignments, generate/publish draws, auto-schedule, void matches for fraud, ban/remove users, promote supervisors, season settings |

**Registration (instant, no approval):** `student_id` (unique; exactly 12 digits, first 4 a year `1900–2099` — e.g. `202353080159`), name, gender (Male/Female — drives category eligibility), password. Fake accounts are handled after the fact by supervisor ban/removal.

**Bootstrap:** The first Supervisor is created during deployment setup (seed/script), never via public registration. That supervisor promotes others.

## 4. Use Case A — Everyday Challenges & Season Rankings

### 4.1 Formats & categories
- Singles (1v1) and doubles (2v2). Mixed doubles = 1 male + 1 female per team.
- Five ranking categories: **Men's Singles, Women's Singles, Men's Doubles, Women's Doubles, Mixed Doubles**.
- Category is auto-derived from format + player genders; nobody picks a category manually.

### 4.2 Challenge lifecycle
1. **Create** — Any present player creates a challenge: chooses format, taps partner/opponent(s), and either picks a referee **or taps "I'll referee"** (a referee may also create a challenge with himself as referee). The referee is never a player in that match (the "5th player").
2. **Accept** — All players + referee receive in-account notifications and tap Accept. **The game cannot start until everyone has accepted.** Any decline cancels the challenge.
3. **Expire** — Unstarted challenges expire after **3 days**. Each student has a configurable limit of active challenges (concurrency control; exact default is a tuning item — see §10).
4. **Start** — Referee taps **Start**. The match is now live/official.
5. **Play & score** — Traditional side-out scoring in real play. In-app, the referee enters the **final score at the end of the (single) game** — no point-by-point entry for everyday games.
6. **Submit & lock** — Referee submits; result locks after a short **typo-correction window (~10 min)**. Referee's result is final; no opponent confirmation step.
7. **Supervisor void (exception only)** — A supervisor may void a match for fraud/wrong players, with a recorded reason (audit log). Routine results are never overruled.

### 4.3 Scoring format (everyday)
One game to **11 points, win by 2** (traditional side-out scoring).

## 5. Rankings, Seasons & Profiles

- **Rating:** Elo-style, per category per player. Beating stronger opponents gains more; beating weaker opponents gains less; symmetric losses. (Win-rate alone was rejected: 1–0 would outrank 20–2 and reward avoiding strong players.) Exact formula/K-factor is an architecture task (§10); principles here are binding.
- **Doubles:** Ratings are individual. A doubles result updates each player's own rating in that category based on team-vs-team expected outcome.
- **Provisional:** A player needs **minimum 5 matches in that category that season** to be officially ranked; below that they appear as provisional below ranked players.
- **Displayed stats:** Rating, season rank, matches played, wins, losses, win-rate.
- **Seasons:** Two per year — **Sep 1–Feb 28/29** and **Mar 1–Aug 31**. At season start every rating resets to an **equal fresh baseline**; stats reset. Previous seasons are frozen and **archived on the player's profile** (final ranks/stats remain visible).
- **Public leaderboard:** Per season per category; visible without login.
- **Personal profile (public):** All category ratings/stats for current season, archived past seasons, match history, tournament trophies/results. Private account data (email etc.) is never shown.

## 6. Use Case B — Supervisor Tournaments

### 6.1 Tournament setup (supervisor)
Supervisor creates a tournament with:
- Title, dates, announcement/venue text
- **Categories enabled** (any subset of the 5)
- **Max entries per student** for this tournament (1, 2, … or all eligible categories)
- Entry cap per category + registration deadline
- Courts (default **3**), slot durations (default: one-game match ≈ 20 min, best-of-3 ≈ 60 min, adjustable before scheduling)
- Scoring format is fixed by the system (see 6.4), not per-tournament

### 6.2 Registration (students)
- Tournament announcement is **public without an account**; registering requires an account.
- Singles: student enters himself. Doubles: registrant names a partner — **partner acceptance is NOT required** (notification-only to the partner; partner may withdraw before the draw).
- Uniqueness enforced by `student_id`: one entry per student per category; a partner cannot be named in two teams in the same category; gender eligibility enforced per category.

### 6.3 Draw & schedule (supervisor + system)
1. Registration closes (deadline or cap reached).
2. Supervisor clicks **Generate Draw** — **pure random lottery**, byes auto-assigned when entries aren't a power of 2.
3. Supervisor previews, then **Publishes** — draw locks, participants are notified. No redraw after publish.
4. System **auto-schedules** all fixtures across the 3 courts: first-round matches get court + estimated start times; later rounds depend on winners, so they get estimated windows that **recalculate live** as results arrive. Schedule times are estimates, not promises.

### 6.4 Match format & refereeing
- **Single-elimination bracket**; semifinal losers play a **3rd-place match**.
- All matches: **one game to 11, win by 2** — except **3rd-place and final: best-of-3 games to 11, win by 2**.
- **Referee list:** Before the tournament starts, the supervisor adds a list of referee students. The system assigns **1 referee per match** from the list (balanced workload, no simultaneous double-booking where avoidable); supervisor may override/reassign, and may add substitutes mid-event if an assigned referee is absent.
- **Live scoring:** Assigned referee scores **point-by-point** using traditional side-out logic (tap rally winner; app computes points/side-outs and second-server state). Large tap targets, **Undo last tap**, game auto-locks at win-by-2, correction only via undo before proceeding.
- **No-show:** The referee controls grace time (schedule is only an estimate). Referee may declare a **walkover** — opponent advances. **Both no-show** = double walkover, next opponent receives a bye, supervisor notified.
- **Live broadcast:** Public tournament page shows per-court live scoreboard (current score, game scores, match status) updating in real time.

### 6.5 Tournament records
Champion, runner-up, and 3rd-place (bronze) per category, plus full bracket/results, are archived on the tournament page and on each player's profile as trophies. **Tournament results never change season Elo ratings or everyday stats.**

## 7. Notifications (V1)

In-app live notifications only (bell + realtime refresh; no email/SMS/push in V1). Events: challenge received/accepted/declined/expired/started/result; tournament registration confirmed, draw published, fixture scheduled/changed, referee assignment, match due/result/walkover.

## 8. UX Principles & Key Screens

**Principles:** mobile-first; least clicks per task; one-thumb big buttons courtside; everything important reachable in ≤2 taps from the relevant list; public pages need no login.

| Screen | Contents / primary actions |
|---|---|
| Home (guest) | Club/court info, notices, next-tournament teaser, past tournaments, gallery, how-it-works |
| Player home (login) | **Pending accepts + active/next matches first (big buttons)**, own season rank cards, recent results |
| Create challenge | Format → tap players (partner/opponents labelled) → referee pick or "I'll referee" → Send |
| Challenge/match page | Participants, format/category, accept status, referee **Start**, score entry |
| Referee live scoring (tournament) | Huge rally-winner taps (+ Undo), current score/games, end-submit |
| Leaderboard (members) | Season + category tabs, rating/rank/W-L/win%; provisional section. Requires sign-in (amended 2026-12-11) |
| Player profile (members) | Per-category season cards, archived seasons, history, trophies. Requires sign-in (amended 2026-12-11) |
| Tournament page (members) | Announcement, categories, registration state, bracket, fixtures by court/time, live scores. Requires sign-in; guests see only the teaser card on the public home (amended 2026-12-11) |
| Supervisor dashboard | Create tournament wizard, registrations list, referee roster, draw, schedule board, live matches, users, void/ban actions |

## 9. Acceptance Criteria (core)

**Everyday:** A challenge cannot start until all players + referee accepted • An expired/declined challenge never affects ratings • A submitted result updates exactly the right category ratings/stats once (idempotent) • Referee cannot edit after the correction window • Supervisor void requires a reason and is audit-logged.

**Ranking:** Win vs stronger opponent moves rating more than win vs weaker • <5 matches in a category ⇒ provisional, unranked • New season ⇒ ratings equal/fresh, old season readable in archive.

**Tournament:** Registration respects cap/deadline/max-entries/gender/uniqueness (incl. partner double-naming) • Draw is random, publish locks it, byes correct for any entry count • Every fixture has exactly one assigned referee from the supervisor's list (or a recorded override) • Live score state is always valid under side-out-to-11/win-by-2 and best-of-3 final rules • Walkover/double-walkover advance the correct players • Tournament outcomes appear as trophies only — season ratings unchanged.

## 10. Open Tuning Items (not yet decided — resolve in ARCHITECTURE/TASKS, not blockers for structure)

- Exact Elo formula: K-factor, baseline value, whether score margin matters, doubles pair-expectation method — **Resolved 2026-12-11 (T-203):** K=32 fixed, no margin effect, doubles pair-average (owner-approved); baseline 1500 (owner-confirmed 2026-12-11; single `RATING_BASELINE` constant, see §11)
- Active-challenge limit default; correction-window exact minutes
- Season timezone handling; `student_id` format validation rules — **Resolved 2026-12-10:** `Asia/Shanghai`; `student_id` = 12 digits, first 4 a year (`1900–2099`, e.g. `202353080159`) (see §11)
- Referee-assignment balancing/conflict rules in detail
- Match slot/changeover defaults per round; estimated-time recalculation policy
- Supervisor bootstrap mechanics and guardrails (e.g. can a supervisor demote another supervisor?)

## 11. Decision Log (confirmed in brainstorm Rounds 1–7)

Instant registration · Supervisor is top role (no Admin) · Fresh-equal season reset, Sep + Mar, archives kept · Tournament results separate from season ratings · 5 gender/format boards · Elo-style rating over win-rate · Everyday: on-site challenge, all-accept before start, referee self-create allowed, 3-day expiry, end-of-game score entry, referee final + typo window + supervisor fraud-void · Tournament: random draw, partner notification-only, `student_id` uniqueness, single-elimination, one-game to 11 except best-of-3 final/3rd-place, supervisor referee list + system assignment, referee-controlled walkover, double-walkover ⇒ bye · Traditional side-out scoring everywhere · Point-by-point live scoring in tournaments only · Mobile-first website only · In-app notifications only (V1) · Public leaderboard/profiles/tournament pages without login.

**Confirmed 2026-12-10 (post-brainstorm, owner-approved):** Stack confirmed as proposed in `ARCHITECTURE.md` §2 (React + Vite + Tailwind mobile-first PWA, Cloudflare Pages Functions + D1, JWT in `httpOnly; Secure; SameSite` cookie, SSE + polling fallback) · UI language English only (V1) · Season/deadline timezone `Asia/Shanghai` · `student_id` strict format: exactly 12 digits, first 4 a year `1900–2099` (e.g. `202353080159`) · Elo numbers (baseline/K/margin/doubles) to be proposed with worked examples for owner approval in T-203 before UI wiring · GitHub (`Developits/Nuist-Pickleball-Club`) + Cloudflare ready (T-001/T-002).

**Confirmed 2026-12-11 (T-203, owner-approved with worked examples):** Elo `E=1/(1+10^(−Δ/400))`, `delta=K·(score−E)` · K=32 fixed for all matches/categories · no margin effect (win/loss only) · doubles = pair-average team expectation with the same team delta applied individually per player · baseline 1500 (owner-confirmed 2026-12-11; single `RATING_BASELINE` constant in `src/lib/rating.ts`).

**Confirmed 2026-12-11 (Design phase, owner Q&A in DESIGN.md §9):** Public access is narrowed — the guest home page shows club/court information, notices, a photo gallery, past tournaments, and upcoming-tournament teasers; **leaderboards, player profiles, season archives, recent results, and full tournament pages (including live scores) require sign-in** (UI and APIs). This supersedes the earlier "visible without login" decisions for those surfaces. Brand direction: Court Green + Lime palette, ball-and-paddle logo, bottom-tab mobile navigation for logged-in users.
