# NPC API endpoints

Generated from `functions/api/` route files. Auth column: session cookie JWT;
Player = any signed-in active user, Supervisor = supervisor role (rechecked per request).

| Method | Path | Auth |
|---|---|---|
| POST | `/apiauth/login` | Player |
| POST | `/apiauth/logout` | Player |
| POST | `/apiauth/register` | Player |
| GET | `/apichallenges` | Player |
| POST | `/apichallenges` | Player |
| DELETE | `/apichallenges/:id` | Player |
| GET | `/apichallenges/:id` | Player |
| PUT | `/apichallenges/:id` | Player |
| POST | `/apichallenges/:id/accept` | Player |
| POST | `/apichallenges/:id/decline` | Player |
| POST | `/apichallenges/:id/start` | Player |
| GET | `/apievents` | Player |
| GET | `/apifixtures/:id` | Player |
| POST | `/apifixtures/:id/rally` | Player |
| POST | `/apifixtures/:id/start` | Player |
| POST | `/apifixtures/:id/undo` | Player |
| POST | `/apifixtures/:id/walkover` | Player |
| GET | `/apihealth` | Public |
| POST | `/apiinternal/season-rollover` | Player |
| GET | `/apileaderboard` | Public |
| POST | `/apimatches/:id/score` | Player |
| POST | `/apimatches/:id/score/correction` | Player |
| GET | `/apimatches/:id/scoring` | Player |
| POST | `/apimatches/:id/scoring/rally` | Player |
| POST | `/apimatches/:id/scoring/setup` | Player |
| POST | `/apimatches/:id/scoring/undo` | Player |
| GET | `/apime` | Player |
| GET | `/apinotices` | Public |
| GET | `/apinotifications` | Player |
| POST | `/apinotifications/read` | Player |
| GET | `/api/players/:id/profile?offset=50` | Player |
| GET | `/apiplayers/search` | Player |
| GET | `/apipublic/tournaments` | Public |
| GET | `/apiresults/recent` | Player |
| GET | `/apiseasons` | Public |
| GET | `/apisupervisor/audit-log` | Supervisor |
| POST | `/apisupervisor/matches/:id/void` | Supervisor |
| POST | `/apisupervisor/notices` | Supervisor |
| DELETE | `/apisupervisor/notices/:id` | Supervisor |
| PUT | `/apisupervisor/notices/:id` | Supervisor |
| DELETE | `/apisupervisor/notices/delete` | Supervisor |
| POST | `/apisupervisor/notices/delete` | Supervisor |
| POST | `/apisupervisor/notices/pin` | Supervisor |
| POST | `/apisupervisor/seasons/rollover` | Supervisor |
| GET | `/apisupervisor/tournaments` | Supervisor |
| POST | `/apisupervisor/tournaments` | Supervisor |
| DELETE | `/apisupervisor/tournaments/:id` | Supervisor |
| GET | `/apisupervisor/tournaments/:id` | Supervisor |
| PUT | `/apisupervisor/tournaments/:id` | Supervisor |
| POST | `/apisupervisor/tournaments/:id/draw/generate` | Supervisor |
| POST | `/apisupervisor/tournaments/:id/draw/publish` | Supervisor |
| POST | `/apisupervisor/tournaments/:id/draw/void` | Supervisor |
| GET | `/apisupervisor/tournaments/:id/entries` | Supervisor |
| POST | `/apisupervisor/tournaments/:id/entries/remove` | Supervisor |
| POST | `/apisupervisor/tournaments/:id/fixtures/:fixtureId/referee` | Supervisor |
| GET | `/apisupervisor/tournaments/:id/referees` | Supervisor |
| POST | `/apisupervisor/tournaments/:id/referees` | Supervisor |
| POST | `/apisupervisor/tournaments/:id/referees/remove` | Supervisor |
| POST | `/apisupervisor/tournaments/:id/registration/close` | Supervisor |
| POST | `/apisupervisor/tournaments/:id/registration/open` | Supervisor |
| GET | `/apisupervisor/users` | Supervisor |
| POST | `/apisupervisor/users/ban` | Supervisor |
| POST | `/apisupervisor/users/promote` | Supervisor |
| POST | `/apisupervisor/users/remove` | Supervisor |
| POST | `/apisupervisor/users/unban` | Supervisor |
| GET | `/apitournaments` | Player |
| GET | `/apitournaments/:id` | Player |
| POST | `/apitournaments/:id/entries/:entryId/withdraw` | Player |
| POST | `/apitournaments/:id/entries/:entryId/withdraw-partner` | Player |
| GET | `/apitournaments/:id/live` | Player |
| GET | `/apitournaments/:id/live-events` | Player |
| POST | `/apitournaments/:id/register` | Player |

`GET /api/players/:id/profile` accepts an optional `offset` query (non-negative integer, default `0`). Match history returns 50 matches per page; `profile.matchPagination` reports `offset`, `limit`, `total`, `hasMore`, and `nextOffset`. Invalid offsets return `400 validation_error`.
