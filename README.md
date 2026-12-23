# Nuist-Pickleball-Club

NUIST Pickleball Platform — a mobile-first web app for all NUIST students to
play pickleball, record everyday matches, climb public season rankings, and
follow supervisor-run tournaments with live scoring.

**Status:** Epic 0 foundations — T-001 (stack confirmed) done, T-002 scaffold
in this commit. Product truth lives in the docs; read in order:
[`PRD.md`](PRD.md) → [`TASKS.md`](TASKS.md) → [`ARCHITECTURE.md`](ARCHITECTURE.md) → [`AGENT.md`](AGENT.md).

## Stack (confirmed in T-001, 2026-12-10)

| Layer | Choice |
|---|---|
| Frontend | React + Vite + Tailwind CSS (v4), mobile-first PWA shell |
| API | Cloudflare Pages Functions (`functions/`, same deploy) |
| Database | Cloudflare D1 (SQLite), binding `DB` — see `wrangler.toml`, `migrations/` |
| Auth (planned, Epic 1) | JWT in `httpOnly; Secure; SameSite` cookie, DB role/status recheck |
| Realtime (planned) | SSE + polling fallback |
| Tests | Node built-in test runner (`node --test`) |

Confirmed product defaults: UI English only (V1) · timezone `Asia/Shanghai` ·
`student_id` is exactly 12 digits starting with a year 1900–2099
(e.g. `202353080159`, enforced by `src/lib/studentId.ts`) · season ratings are
never affected by tournament results.

## Quick start

Prerequisites: Node ≥ 20 and a logged-in Wrangler session (`npx wrangler login`)
for Pages/D1 commands.

```sh
npm install
npm run dev        # Vite frontend only (http://localhost:5173)
npm run check      # lint + typecheck + tests + build — must stay green
```

Full-stack local dev (frontend + Pages Functions + local D1) — required to
exercise the login/registration forms, which call `/api/*`:

```sh
cp .dev.vars.example .dev.vars   # then set a random JWT_SECRET (≥32 chars)
npm run build
npm run db:migrate:local
npm run seed:demo                # synthetic classroom accounts (local only)
npm run pages:dev                # http://localhost:8788, probe: /api/health
```

Demo accounts (local only, created by `seed:demo`): supervisor
`202600000001` / `DemoSuper2026!`; players `202600000101`–`104` and
`202600000201`–`204` / `DemoPlayer2026!`. Course CRUD endpoints are
documented in [`docs/api/crud.md`](docs/api/crud.md); the full route
list is in [`docs/api/endpoints.md`](docs/api/endpoints.md). The
consolidated fresh-install schema is `database/schema.sql`.

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Production build into `dist/` |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` for app (`src/`) and functions (`functions/`) |
| `npm test` | Node built-in test runner |
| `npm run check` | lint + typecheck + tests + build (the gate) |
| `npm run db:create` | Create the D1 database (once) |
| `npm run db:migrate:local` / `:remote` | Apply `migrations/` to local / remote D1 |
| `npm run pages:dev` | Wrangler Pages dev with local D1 |

## Database setup

The D1 database `nuist-pickleball-club` is bound as `DB` in `wrangler.toml`.
If you are setting up a fresh Cloudflare account:

```sh
npm run db:create   # prints a `database_id` — paste it into wrangler.toml
npm run db:migrate:remote
```

## First supervisor (T-004)

`scripts/bootstrap-supervisor.ts` creates the first Supervisor account
directly in D1 — never via public registration. Inputs come only from
environment variables (never command-line args, so the password stays out
of shell history):

| Env var | Rule |
|---|---|
| `BOOTSTRAP_STUDENT_ID` | 12 digits, first 4 a year 1900–2099 |
| `BOOTSTRAP_NAME` | Display name |
| `BOOTSTRAP_GENDER` | `male` or `female` |
| `BOOTSTRAP_PASSWORD` | At least 12 characters (bcrypt cost 12; never logged) |

The script refuses to run if any supervisor already exists. Test it against
local D1 first (dummy values are fine), then the owner runs the production
version in their own terminal:

```sh
export BOOTSTRAP_STUDENT_ID=202600000001   # your real ID, same format
export BOOTSTRAP_NAME='Your Name'
export BOOTSTRAP_GENDER=male                # or female
read -s BOOTSTRAP_PASSWORD && export BOOTSTRAP_PASSWORD && echo
npm run bootstrap:local                     # optional local trial
npm run bootstrap:remote                    # production D1
unset BOOTSTRAP_PASSWORD
```

Note: this creates the account row; sign-in itself lands with T-101/T-102
(Epic 1 auth).

## Secrets

Never commit secrets. Local dev secrets go in `.dev.vars` (gitignored,
template: `.dev.vars.example`). Production secrets are set outside the repo:

```sh
npx wrangler pages secret put JWT_SECRET --project-name nuist-pickleball-club
```

The app will fail closed on a missing/short `JWT_SECRET` (enforced in T-102);
there is no fallback secret anywhere.

### Rate limiting & security headers (T-802)

`functions/_middleware.ts` rate-limits every request by fixed D1 windows
(login 10/min and register 5/min per IP; other mutations 120/min; fixture
rally/undo 600/min; reads 600/min) and sets `nosniff`, frame denial, a
self-only CSP, referrer/permissions policies, and HSTS on every response.
The limiter fails open (with an error log) if its store is unavailable.

### Season rollover (T-804)

The scheduled GitHub Actions workflow `season-rollover.yml` POSTs daily
(00:05 Asia/Shanghai) to `/api/internal/season-rollover` with the
`x-rollover-secret` header. Set the same generated value in both places
(never commit it; Pages secrets bind at deployment time, so redeploy after
setting a new one):

```sh
openssl rand -hex 32 | npx wrangler pages secret put ROLLOVER_SECRET --project-name nuist-pickleball-club
gh secret set ROLLOVER_SECRET   # same value
```

Supervisors can also trigger it manually via
`POST /api/supervisor/seasons/rollover`. Rollover archives the old
season's ratings and activates the new period (also lazily on the first
write of a new season); ordinary days are no-ops with no audit row.

## Layout

```
functions/api/health.ts   Pages Function probe (GET /api/health)
functions/lib/applyResult.ts  Transactional idempotent result application (library; referee submit endpoint in T-304)
migrations/               D1 migrations (real schema from Epic 1)
public/                   PWA manifest + icon
src/
  lib/studentId.ts        Confirmed student_id format (pure, unit-tested)
  lib/season.ts           Season periods (Fall/Spring, Asia/Shanghai, pure, unit-tested)
  lib/category.ts         Category derivation + eligibility (pure, unit-tested)
  lib/rating.ts           Elo engine (baseline 1500 owner-confirmed, K=32, no margin, pair-average doubles) + provisional rule (<5 matches) & leaderboard ordering
  api.ts                  Auth API client (register/login/logout/me, fake-fetch tested)
  components/AuthForms.tsx  Login + registration forms (T-105)
  App.tsx                 Public shell: header/session state, guest home with
                          tournaments/leaderboard/results sections (empty states
                          until Epics 2/4/5 wire real data), how-it-works
  main.tsx, index.css
wrangler.toml             Pages + D1 configuration
docs/RUNBOOK.md           Supervisor operations & launch checklist
```

## API

### `POST /api/auth/register` (T-101)

Instant registration — no approval, no auto-login (sign-in is T-102), and
`role`/`status` are never client-settable (unknown fields are rejected).

Request JSON:

```json
{ "student_id": "202600000099", "name": "Local Player", "gender": "female", "password": "correct-horse-1" }
```

- `student_id`: 12 digits starting with a year 1900–2099, unique
- `name`: 1–100 chars (trimmed) · `gender`: `male` | `female`
- `password`: 8–72 chars, stored only as a bcrypt hash (cost 10 in-Worker)

Responses: `201 {user:{id,student_id,name,gender,role:"player",status:"active"}}` ·
`400 {error:"validation_error"}` · `409 {error:"conflict"}` for a duplicate
`student_id` · `500 {error:"internal_error"}` (generic, no DB details).
Registration form UI lands with the T-105 shell; rate limiting lands in T-802.

### `POST /api/auth/login` · `POST /api/auth/logout` (T-102)

- Login request: `{ "student_id": "...", "password": "..." }` →
  `200 {user:{...}}` plus a `session` cookie (HS256 JWT via `jose`,
  7-day expiry, claims `sub`=user id + `role` snapshot):
  `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800`.
- Unknown user, wrong password, and banned accounts all return the same
  generic `401 invalid_credentials` (unknown users are compared against a
  dummy hash for timing parity).
- Logout → `200 {ok:true}` and clears the cookie. JWTs are stateless, so
  a copied token remains valid until expiry; sensitive routes must still
  re-verify role/status against the DB (T-103).
- **Fail-closed secret:** login refuses (`500`, before any DB work) unless
  `JWT_SECRET` is set to ≥32 characters — there is no fallback secret.
  Local: put a generated value in `.dev.vars` (`openssl rand -hex 32`).
  Production: `openssl rand -hex 32 | npx wrangler pages secret put JWT_SECRET --project-name nuist-pickleball-club`.

### Auth guards + `GET /api/me` (T-103)

`functions/lib/authGuard.ts` provides `requireAuthenticatedUser` and
`requireSupervisor`. Both verify the JWT, **then re-read the user from D1
on every request** — the token's role claim is a snapshot and is never
trusted, so promotions, bans, and deletions apply immediately.

- `401 unauthorized`: no cookie, invalid/expired token, or deleted user
- `403 forbidden`: authenticated but banned, or not a supervisor
- `500`: missing/short `JWT_SECRET` (fail-closed, before DB work)

`GET /api/me` returns the current DB user (`200 {user:{...}}`, no hash)
for any active logged-in account.

### Supervisor user management (T-104)

All routes require `requireSupervisor` (401/403/500 semantics above):

| Route | Body / params | Notes |
|---|---|---|
| `GET /api/supervisor/users` | `?search=&limit=50&offset=0` | student_id prefix or name substring match; summaries only, never hashes |
| `POST /api/supervisor/users/ban` | `{student_id, reason?}` | idempotent; cannot ban yourself |
| `POST /api/supervisor/users/unban` | `{student_id, reason?}` | idempotent |
| `POST /api/supervisor/users/promote` | `{student_id, reason?}` | active players only (`409` if banned); idempotent |
| `POST /api/supervisor/users/remove` | `{student_id, reason?}` | hard delete; supervisors and self cannot be removed (`403`) |

Every actual state change writes an `audit_log` row (actor + target
`student_id` snapshots, action, optional reason ≤500 chars) in the same
D1 batch as the mutation; idempotent no-ops write nothing. Unknown
targets → `404`. There is no demote endpoint in V1.

### Everyday challenges & matches (Epic 3)

Authenticated (cookie) routes; category is always derived server-side:

| Route | Who | What |
|---|---|---|
| `POST /api/challenges` | player/referee creator | `{format, team1StudentIds, team2StudentIds, refereeStudentId \| refereeSelf}` — active limit 5 (provisional) |
| `GET /api/challenges`, `GET /api/challenges/:id` | involved users | list/detail incl. participants, acceptance, match + game |
| `POST /api/challenges/:id/accept` / `decline` | involved users | last acceptance flips to `accepted`; decline cancels |
| `POST /api/challenges/:id/start` | referee | only from `accepted`; creates the match |
| `POST /api/matches/:id/score` | referee | final score to 11 win by 2; applies ratings exactly once (T-205) |
| `POST /api/matches/:id/score/correction` | referee | within 10 minutes of submit; atomic reversal + reapply |
| `POST /api/supervisor/matches/:id/void` | supervisor | `{reason}` mandatory; reverses net rating effect + audit |
| `GET /api/notifications`, `POST /api/notifications/read` | account owner | own notifications; unread filter; mark one/all read |

Unstarted challenges expire after 3 days (enforced lazily on the paths
above). The Challenges UI (`src/components/Challenges.tsx`) drives all of
the above; notifications have their own view with an unread badge.

### Public leaderboard, profiles & recent results (Epic 4)

No login required; banned accounts are excluded/hidden:

| Route | What |
|---|---|
| `GET /api/seasons` | All materialized seasons, newest first (selector source) |
| `GET /api/leaderboard?category=&seasonId=` | Ranked + provisional rows for a category (default: current calendar season, men's singles) |
| `GET /api/players/:id/profile` | Current-season category cards (with rank), archived seasons, match history, trophies |
| `GET /api/results/recent?limit=` | Latest completed/voided everyday matches (max 50) |

## Deploy

CI lives in `.github/workflows/ci.yml` (T-003):

- Every PR and every push to `main`: `npm ci` + `npm run check`
  (lint + typecheck + tests + build) on Node 22.
- Deploy runs **only** on push to `main`, only after the check job is green,
  and deploys the exact `dist` artifact that job built to the Cloudflare
  Pages project `nuist-pickleball-club` (https://nuist-pickleball-club.pages.dev).

**One-time setup (owner):** create a scoped Cloudflare API token
(Dashboard → My Profile → API Tokens → Custom token with
Account · Cloudflare Pages · Edit for this account), then store it and the
account ID as repository secrets:

```sh
gh secret set CLOUDFLARE_API_TOKEN        # paste token when prompted
npx wrangler whoami                       # shows Account ID
gh secret set CLOUDFLARE_ACCOUNT_ID       # paste account ID when prompted
```

Until both secrets exist the deploy job skips itself with a warning (CI
stays green); once they are set, the next push to `main` deploys
automatically. Manual emergency deploy from a green local check:
`npm run build && npx wrangler pages deploy dist --project-name nuist-pickleball-club --branch main`.
