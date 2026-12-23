# NUIST Pickleball Club

A mobile-first web platform for NUIST pickleball players, referees, and club supervisors. It combines everyday match challenges and seasonal rankings with supervisor-managed tournaments and live scoring.

**Project status:** active application code on `main`. A hosted instance is available at [nuist-pickleball-club.pages.dev](https://nuist-pickleball-club.pages.dev). Public availability does not by itself establish production readiness for a new club or database.

## What is implemented

- Student registration, login, logout, and role/status checks
- Supervisor account administration and an audit log
- Seasonal Elo ratings, category leaderboards, profiles, and recent results
- Everyday singles and doubles challenges, participant acceptance, referee scoring, corrections, voids, and notifications
- Tournament creation, registration, draws, fixtures, referee assignment, rally scoring, and public live views
- Notices, Server-Sent Events, request rate limiting, and security headers
- A mobile React interface and installable PWA assets

Tournament results and everyday season ratings are modeled separately.

## Architecture

```text
React + Vite frontend
        |
        | /api/* and SSE
        v
Cloudflare Pages Functions
        |
        v
Cloudflare D1 (SQLite)
```

The frontend lives in `src/`, API routes in `functions/api/`, shared server logic in `functions/lib/`, and ordered D1 migrations in `migrations/`.

## Technology

- React 19, TypeScript, Vite, and Tailwind CSS
- Cloudflare Pages Functions and Wrangler
- Cloudflare D1
- `jose` for JWT handling and `bcryptjs` for password hashing
- Node's built-in test runner, ESLint, and TypeScript checks

## Requirements

- Node.js 20 or newer
- npm
- Wrangler access for Cloudflare D1 or remote deployment work

## Local development

Install the locked dependencies:

```bash
npm ci
```

For the frontend-only Vite server:

```bash
npm run dev
```

The frontend-only server does not provide `/api/*`. To run the frontend, Pages Functions, and a local D1 database together:

```bash
cp .dev.vars.example .dev.vars
# Set JWT_SECRET in .dev.vars to a random value of at least 32 characters.
npm run build
npm run db:migrate:local
npm run seed:demo                # synthetic classroom accounts (local only)
npm run pages:dev                # http://localhost:8788, probe: /api/health
```

Wrangler serves the built application and Functions and prints the local URL. Keep `.dev.vars` out of version control.

Demo accounts (local only, created by `seed:demo`): supervisor
`202600000001` / `DemoSuper2026!`; players `202600000101`–`104` and
`202600000201`–`204` / `DemoPlayer2026!`. Course CRUD endpoints are
documented in [`docs/api/crud.md`](docs/api/crud.md); the full route
list is in [`docs/api/endpoints.md`](docs/api/endpoints.md). The
consolidated fresh-install schema is `database/schema.sql`.

## Scripts

## Database and first supervisor

`wrangler.toml` binds the D1 database as `DB`, and `migrations/` contains the schema history. For a newly provisioned Cloudflare account, the repository exposes these scripts:

```bash
npm run db:create
npm run db:migrate:remote
```

Review the target account and database before any remote migration.

The first supervisor is created directly in D1 rather than through public registration. Supply the required values through environment variables, then run the local bootstrap first:

```bash
export BOOTSTRAP_STUDENT_ID=202600000001
export BOOTSTRAP_NAME='Local Supervisor'
export BOOTSTRAP_GENDER=male
read -s BOOTSTRAP_PASSWORD && export BOOTSTRAP_PASSWORD && echo
npm run bootstrap:local
unset BOOTSTRAP_PASSWORD
```

The script validates its inputs and refuses to create another supervisor when one already exists. `npm run bootstrap:remote` targets remote D1 and should only be used by an authorized operator after the local path is understood.

## Quality checks

```bash
npm run check
```

`check` runs linting, TypeScript checks, the Node test suite, and a production build. Individual commands are also available:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Deployment

`.github/workflows/ci.yml` checks pull requests and pushes to `main`. On a successful push, its deploy job can publish `dist/` to the Cloudflare Pages project `nuist-pickleball-club` when `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are configured as repository secrets.

Application secrets are configured outside the repository, for example:

```bash
npx wrangler pages secret put JWT_SECRET --project-name nuist-pickleball-club
```

The scheduled season-rollover workflow has its own shared secret boundary; consult `docs/RUNBOOK.md` before enabling or operating it.

## Repository map

```text
src/                     React application and domain utilities
functions/api/           Pages Function routes
functions/lib/           Authentication, ratings, matches, tournaments, SSE
migrations/              D1 migrations
scripts/                 Supervisor bootstrap tooling
public/                  PWA manifest and static assets
tests/                   Server and integration-style regression tests
docs/RUNBOOK.md          Operational guidance
ARCHITECTURE.md           System design and trust boundaries
```

## Security notes

- Never commit JWT, rollover, Cloudflare, or account credentials.
- Server routes re-check account state and role rather than trusting a client role.
- Treat remote D1 migrations, supervisor bootstrap, and season rollover as privileged operations.
- Review the rate-limit and session model before adapting the project to a different threat model.

## License

No license file is included. Public repository visibility does not grant an open-source license by itself.
