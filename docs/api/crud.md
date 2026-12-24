# Course CRUD endpoints (Group 14 release)

All responses are JSON. Errors use `{ "error": string, "message": string }`
with 400 validation, 401 unauthenticated, 403 wrong role/owner,
404 missing resource and 409 lifecycle conflict. Full route list:
[endpoints.md](endpoints.md).

## Notices — Supervisor

| Method | Path | Body | Success |
|---|---|---|---|
| POST | `/api/supervisor/notices` | `{title, body, pinned?}` | 201 `{notice}` |
| GET | `/api/notices` | — | 200 `{notices[]}` (public) |
| PUT | `/api/supervisor/notices/:id` | `{title, body}` | 200 `{notice}` |
| DELETE | `/api/supervisor/notices/:id` | — | 200 `{ok, removedId}` |

Legacy POST `/pin` and `/delete` remain for compatibility.

## Tournaments — Supervisor

| Method | Path | Body | Success |
|---|---|---|---|
| POST | `/api/supervisor/tournaments` | createTournament body | 201 detail |
| GET | `/api/supervisor/tournaments` | — | 200 list |
| GET | `/api/supervisor/tournaments/:id` | — | 200 detail |
| PUT | `/api/supervisor/tournaments/:id` | `{title?, startsOn?, endsOn?, announcement?, venue?}` | 200 detail |
| DELETE | `/api/supervisor/tournaments/:id` | — | 200 `{ok, removedId}` |

PUT is allowed only in `draft`, `registration_open` or `closed`.
DELETE is allowed only for an empty `draft` (no entries or fixtures);
the guarded batch writes the delete audit row and deletes the tournament,
with categories removed by foreign-key cascade only when that delete
succeeds.

## Challenges — creator (Player)

| Method | Path | Body | Success |
|---|---|---|---|
| POST | `/api/challenges` | createChallenge body | 201 `{challenge}` |
| GET | `/api/challenges`, `/api/challenges/:id` | — | 200 |
| PUT | `/api/challenges/:id` | createChallenge body | 200 `{challenge}` |
| DELETE | `/api/challenges/:id` | — | 200 `{ok, removedId}` |

PUT is creator-only for `pending`/`accepted` challenges. Approvals
reset to pending, removed participants are notified, a fresh 3-day
expiry applies. DELETE is creator-only for `pending` challenges and
writes an audit row before removal.
