# Supervisor Runbook — NUIST Pickleball Club

Production: https://nuist-pickleball-club.pages.dev · Repo:
`Developits/Nuist-Pickleball-Club` · Stack/deploy details in `../README.md`.

## Secrets (never commit, never paste into chat/tickets)

| Secret | Where | Purpose |
|---|---|---|
| `JWT_SECRET` (≥32 chars) | Pages env (production) + local `.dev.vars` | Session tokens. Missing/short → login fails closed with 500. |
| `ROLLOVER_SECRET` | Pages env (production) + GitHub Actions secret (same value) | Season-rollover job endpoint. |

Rotate: generate a new value, set it in both places, then **redeploy**
(Pages secrets bind at deployment time):

```sh
openssl rand -hex 32 | npx wrangler pages secret put JWT_SECRET --project-name nuist-pickleball-club
openssl rand -hex 32 | npx wrangler pages secret put ROLLOVER_SECRET --project-name nuist-pickleball-club
gh secret set ROLLOVER_SECRET   # same value as the Pages one
npm run build && npx wrangler pages deploy dist --project-name nuist-pickleball-club --branch main
```

## Season start / rollover

- Verify: `curl https://nuist-pickleball-club.pages.dev/api/seasons`
- The daily GitHub Actions job (`.github/workflows/season-rollover.yml`,
  00:05 Asia/Shanghai) triggers archive + activation on boundary days.
  Ordinary days are no-ops. Manual trigger (supervisor signed in):
  Supervisor view has no button — call
  `POST /api/supervisor/seasons/rollover` with the supervisor cookie, or
  the internal endpoint with the `x-rollover-secret` header.
- Ratings start fresh at the baseline each season (see the provisional
  1500 baseline note in `PRD.md` §11 — confirm before first rated play).

## Running a tournament (the happy path)

1. **Create** (Supervisor view): title, dates, venue/announcement,
   courts (default 3), slot minutes (one-game 20 / best-of-3 60 /
   changeover 5), max entries per student (blank = all eligible), and
   per-category cap + registration deadline. Saving creates a **draft**
   (invisible publicly).
2. **Open registration**, then share the public tournament page link.
   Students register (account required); doubles partners are named by
   student ID and notified (no acceptance needed; they can withdraw).
3. **Close registration** at the deadline (or let caps fill categories).
   Check the Registrations panel for flags (inactive accounts,
   partner problems) and remove bad entries before the draw.
4. **Referee roster**: add referee students (they should not be playing
   simultaneously — the assigner enforces this). Add substitutes any
   time before matches finish.
5. **Generate draw** (optional seed for reproducibility; the seed is
   stored and shown after generation). Preview fixtures in the panel.
6. **Publish draw**: schedules every fixture (court + estimated start;
   estimates move as results arrive) and assigns exactly one referee
   per fixture. Publish refuses if any fixture cannot be staffed —
   add referees and retry. Entrants and referees are notified.
   To redo the draw before any match starts: *Void draw* (reason
   required) returns to `closed`; fix entries/roster and regenerate.
7. **Live scoring**: the assigned referee opens the tournament page on
   their phone, chooses the first serving team, taps **Start match**,
   then taps the rally-winning team's big button for every rally.
   **Undo** only works while the match is live. Walkovers (including
   double walkovers) are declared from the same panel; supervisors are
   notified of doubles. Bracket advancement is automatic.
8. **Finish**: when the final and 3rd-place match are decided the
   tournament completes; champion/runner-up/3rd trophies appear on
   player profiles. Tournament results never affect season ratings.
9. **Overrides**: a supervisor can reassign a scheduled fixture's
   referee from the fixture row (recorded + audited).

## Everyday matches — supervisor interventions

- **Void a result** (fraud/wrong players only): Challenges view →
  completed match → *Void result…* with a mandatory reason. Ratings
  reverse net of any corrections; the void is audited and players
  notified. Routine results are never overruled.
- **Users**: Supervisor view has no separate user panel yet — user
  management (ban/unban/remove/promote) is API-only:
  list/search `GET /api/supervisor/users`, actions under
  `POST /api/supervisor/users/{ban|unban|remove|promote}` (see README).
  Every action is audited.

## Health checks

```sh
curl https://nuist-pickleball-club.pages.dev/api/health
curl https://nuist-pickleball-club.pages.dev/api/seasons
curl "https://nuist-pickleball-club.pages.dev/api/leaderboard?category=mens_singles"
curl https://nuist-pickleball-club.pages.dev/api/tournaments
```

- Login returns `500` → `JWT_SECRET` missing/short in Pages env (or the
  running deployment predates the secret). Set it and redeploy.
- `429` responses → rate-limit windows (login 10/min/IP, register
  5/min/IP, mutations 120/min, rally 600/min). Wait for `Retry-After`.
- Live page looks stale → SSE is down but polling (5s) is the fallback;
  check `/api/tournaments/<id>/live` directly.
- Publish refuses for staffing → add roster referees (step 4) and retry.
- Audit trail: Supervisor view → *Audit log* (filter by action).

## Migrations & deploys

```sh
npx wrangler d1 migrations apply nuist-pickleball-club --remote   # after merging migration changes
npx wrangler pages deployment list --project-name nuist-pickleball-club
```

Deploys are automatic: green CI on `main` deploys to Cloudflare Pages.
To roll back, redeploy the previous commit's build (checkout that
commit, `npm run build`, `wrangler pages deploy dist ...`) — database
migrations are forward-only, so prefer rolling code back over schema.

## Launch checklist (2026-12-11)

- [x] First Supervisor created (bootstrap, T-004) — verified in prod DB
- [x] `JWT_SECRET` + `ROLLOVER_SECRET` set in Pages (encrypted, listed);
      `ROLLOVER_SECRET` also set as a GitHub Actions secret
- [x] Production season initialized via the internal rollover endpoint:
      `2026–2027 Fall` (2026-09-01 → 2027-02-28) is current — see `/api/seasons`
- [x] Remote migrations applied through `0011`
- [x] This runbook
- [ ] **Owner**: confirm the provisional 1500 rating baseline
      (`PRD.md` §11) before the first rated matches are recorded
- [x] **Owner**: real-phone courtside pass — Honor 90 Pro recording
      (2026-12-11, Android 15 / Chrome 158) reviewed frame-by-frame:
      home, sign-in, and challenge creation work at phone width; the
      recording exposed header overflow (clipped nav + horizontal pan),
      fixed in the mobile-header-overflow follow-up. One last visual
      re-check of the header on device after deploy is recommended.
