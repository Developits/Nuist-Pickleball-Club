import assert from "node:assert/strict";
import test from "node:test";
import { onRequestPost as acceptHandler } from "../functions/api/challenges/[id]/accept.ts";
import { onRequestPost as startHandler } from "../functions/api/challenges/[id]/start.ts";
import { onRequestPost as createHandler } from "../functions/api/challenges.ts";
import { onRequestPost as correctHandler } from "../functions/api/matches/[id]/score/correction.ts";
import { onRequestPost as scoreHandler } from "../functions/api/matches/[id]/score.ts";
import { validateFinalScore } from "../functions/lib/everydayMatches.ts";
import { signSessionToken } from "../functions/lib/session.ts";
import { createTestDb, TEST_SECRET, type SeededUser } from "./fakeD1.ts";

type Handler = (ctx: unknown) => Promise<Response>;
type Db = ReturnType<typeof createTestDb>;

const sid = (n: number) => `2026${String(n).padStart(8, "0")}`;

async function authed(
  user: SeededUser,
  init: RequestInit & { url?: string } = {},
): Promise<Request> {
  const token = await signSessionToken({ id: user.id, role: user.role }, TEST_SECRET);
  return new Request(init.url ?? "http://localhost/", {
    method: init.method ?? "GET",
    headers: { Cookie: `session=${token}`, ...(init.headers ?? {}) },
    body: init.body,
  });
}

async function call(
  handlerFn: unknown,
  db: Db,
  request: Request,
  id?: number,
): Promise<Response> {
  const handler = handlerFn as Handler;
  return handler({
    request,
    env: { DB: db.DB, JWT_SECRET: TEST_SECRET },
    params: id === undefined ? {} : { id: String(id) },
  });
}

function seedPlayers(db: Db) {
  return {
    p1: db.seedUser({ studentId: sid(101), name: "Player One", gender: "male" }),
    p2: db.seedUser({ studentId: sid(102), name: "Player Two", gender: "male" }),
    referee: db.seedUser({ studentId: sid(201), name: "Referee", gender: "female" }),
    outsider: db.seedUser({ studentId: sid(105), name: "Outsider", gender: "female" }),
  };
}

type Players = ReturnType<typeof seedPlayers>;

async function createSingles(db: Db, players: Players): Promise<number> {
  const response = await call(
    createHandler,
    db,
    await authed(players.p1, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        format: "singles",
        team1StudentIds: [players.p1.student_id],
        team2StudentIds: [players.p2.student_id],
        refereeStudentId: players.referee.student_id,
      }),
    }),
  );
  assert.equal(response.status, 201);
  const body = (await response.json()) as { challenge: { id: number } };
  return body.challenge.id;
}

async function acceptAll(db: Db, players: Players, challengeId: number) {
  for (const user of [players.p2, players.referee]) {
    const response = await callWith(
      acceptHandler,
      db,
      await authed(user, {
        url: `http://localhost/api/challenges/${challengeId}/accept`,
        method: "POST",
      }),
      challengeId,
    );
    assert.equal(response.status, 200);
  }
}

async function callWith(
  handlerFn: unknown,
  db: Db,
  request: Request,
  id: number,
): Promise<Response> {
  return call(handlerFn, db, request, id);
}

async function startMatch(db: Db, players: Players, challengeId: number) {
  return callWith(
    startHandler,
    db,
    await authed(players.referee, {
      url: `http://localhost/api/challenges/${challengeId}/start`,
      method: "POST",
    }),
    challengeId,
  );
}

function matchIdOf(db: Db, challengeId: number): number {
  const row = db.db
    .prepare("SELECT match_id FROM challenges WHERE id = ?")
    .get(challengeId) as unknown as { match_id: number };
  return row.match_id;
}

function ratingOf(db: Db, userId: number, category = "mens_singles") {
  return (
    (db.db
      .prepare(
        "SELECT rating, matches, wins, losses FROM ratings WHERE user_id = ? AND category = ?",
      )
      .get(userId, category) as
      | { rating: number; matches: number; wins: number; losses: number }
      | undefined) ?? null
  );
}

function adjustmentKinds(db: Db, userId: number): string[] {
  return (
    db.db
      .prepare(
        "SELECT kind FROM rating_adjustments WHERE user_id = ? ORDER BY id ASC",
      )
      .all(userId) as unknown as { kind: string }[]
  ).map((r) => r.kind);
}

async function postScore(
  db: Db,
  handlerFn: unknown,
  user: SeededUser,
  matchId: number,
  body: unknown,
) {
  return callWith(
    handlerFn,
    db,
    await authed(user, {
      url: `http://localhost/api/matches/${matchId}/score`,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    matchId,
  );
}

test("validateFinalScore enforces game to 11 win by 2", () => {
  assert.deepEqual(validateFinalScore(11, 0), { ok: true, winner: 1 });
  assert.deepEqual(validateFinalScore(9, 11), { ok: true, winner: 2 });
  assert.deepEqual(validateFinalScore(12, 10), { ok: true, winner: 1 });
  for (const [a, b] of [
    [10, 8],
    [11, 10],
    [11, 11],
    [-1, 11],
    [11.5, 3],
  ] as const) {
    assert.equal(validateFinalScore(a, b).ok, false, `${a}-${b}`);
  }
});

test("start gate: referee only, only after all accepts, expired cannot start", async () => {
  const db = createTestDb();
  const players = seedPlayers(db);
  const challengeId = await createSingles(db, players);

  // Referee too early (still pending).
  assert.equal((await startMatch(db, players, challengeId)).status, 409);

  await acceptAll(db, players, challengeId);

  // Player cannot start even when accepted.
  const byPlayer = await callWith(
    startHandler,
    db,
    await authed(players.p1, {
      url: `http://localhost/api/challenges/${challengeId}/start`,
      method: "POST",
    }),
    challengeId,
  );
  assert.equal(byPlayer.status, 403);

  const started = await startMatch(db, players, challengeId);
  assert.equal(started.status, 201);
  const body = (await started.json()) as {
    challenge: { status: string; match_id: number };
  };
  assert.equal(body.challenge.status, "started");
  assert.ok(body.challenge.match_id > 0);

  // Second start conflicts.
  assert.equal((await startMatch(db, players, challengeId)).status, 409);
});

test("submit score applies ratings exactly once; duplicate submit conflicts", async () => {
  const db = createTestDb();
  const players = seedPlayers(db);
  const challengeId = await createSingles(db, players);
  await acceptAll(db, players, challengeId);
  await startMatch(db, players, challengeId);
  const matchId = matchIdOf(db, challengeId);

  // Outsider cannot submit.
  assert.equal(
    (await postScore(db, scoreHandler, players.outsider, matchId, { team1Score: 11, team2Score: 7 })).status,
    403,
  );
  // Invalid final scores.
  assert.equal(
    (await postScore(db, scoreHandler, players.referee, matchId, { team1Score: 11, team2Score: 10 })).status,
    400,
  );
  assert.equal(
    (await postScore(db, scoreHandler, players.referee, matchId, { team1Score: "11", team2Score: 7 })).status,
    400,
  );

  const submitted = await postScore(db, scoreHandler, players.referee, matchId, {
    team1Score: 11,
    team2Score: 7,
  });
  assert.equal(submitted.status, 200);
  const body = (await submitted.json()) as {
    challenge: { status: string; match: { game: { team1_score: number; winner_team: number } } };
    alreadyApplied: boolean;
  };
  assert.equal(body.alreadyApplied, false);
  assert.equal(body.challenge.status, "completed");
  assert.equal(body.challenge.match.game.team1_score, 11);
  assert.equal(body.challenge.match.game.winner_team, 1);

  assert.deepEqual(
    (() => {
      const r = ratingOf(db, players.p1.id)!;
      return [r.rating, r.matches, r.wins, r.losses];
    })(),
    [1516, 1, 1, 0],
  );
  assert.deepEqual(
    (() => {
      const r = ratingOf(db, players.p2.id)!;
      return [r.rating, r.matches, r.wins, r.losses];
    })(),
    [1484, 1, 0, 1],
  );

  // Duplicate submit conflicts and does not re-apply.
  const duplicate = await postScore(db, scoreHandler, players.referee, matchId, {
    team1Score: 11,
    team2Score: 7,
  });
  assert.equal(duplicate.status, 409);
  assert.equal(ratingOf(db, players.p1.id)?.matches, 1);
});

test("corrections within the window reverse and re-apply; after the window they lock", async () => {
  const db = createTestDb();
  const players = seedPlayers(db);
  const challengeId = await createSingles(db, players);
  await acceptAll(db, players, challengeId);
  await startMatch(db, players, challengeId);
  const matchId = matchIdOf(db, challengeId);
  await postScore(db, scoreHandler, players.referee, matchId, {
    team1Score: 11,
    team2Score: 7,
  });

  // Non-referee cannot correct.
  assert.equal(
    (await postScore(db, correctHandler, players.p1, matchId, { team1Score: 7, team2Score: 11 })).status,
    403,
  );

  // Same score is an idempotent no-op.
  const same = await postScore(db, correctHandler, players.referee, matchId, {
    team1Score: 11,
    team2Score: 7,
  });
  assert.equal(same.status, 200);
  assert.deepEqual(adjustmentKinds(db, players.p1.id), ["apply"]);

  // Flip the winner: ratings must swap exactly.
  const flipped = await postScore(db, correctHandler, players.referee, matchId, {
    team1Score: 7,
    team2Score: 11,
  });
  assert.equal(flipped.status, 200);
  assert.deepEqual(
    (() => {
      const r = ratingOf(db, players.p1.id)!;
      return [r.rating, r.matches, r.wins, r.losses];
    })(),
    [1484, 1, 0, 1],
  );
  assert.deepEqual(
    (() => {
      const r = ratingOf(db, players.p2.id)!;
      return [r.rating, r.matches, r.wins, r.losses];
    })(),
    [1516, 1, 1, 0],
  );
  assert.deepEqual(adjustmentKinds(db, players.p1.id), [
    "apply",
    "reversal",
    "apply",
  ]);

  // Correct back within the (still open) window.
  const back = await postScore(db, correctHandler, players.referee, matchId, {
    team1Score: 11,
    team2Score: 5,
  });
  assert.equal(back.status, 200);
  assert.equal(ratingOf(db, players.p1.id)?.rating, 1516);
  assert.deepEqual(adjustmentKinds(db, players.p1.id), [
    "apply",
    "reversal",
    "apply",
    "reversal",
    "apply",
  ]);

  // Close the window in the past: further corrections lock out.
  db.db
    .prepare("UPDATE matches SET correction_deadline = ? WHERE id = ?")
    .run(new Date(Date.now() - 1000).toISOString(), matchId);
  assert.equal(
    (await postScore(db, correctHandler, players.referee, matchId, { team1Score: 12, team2Score: 10 })).status,
    409,
  );
  assert.equal(ratingOf(db, players.p1.id)?.rating, 1516);
});
