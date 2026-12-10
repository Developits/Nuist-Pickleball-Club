import assert from "node:assert/strict";
import test from "node:test";
import { onRequestPost as acceptHandler } from "../functions/api/challenges/[id]/accept.ts";
import { onRequestPost as startHandler } from "../functions/api/challenges/[id]/start.ts";
import { onRequestPost as createHandler } from "../functions/api/challenges.ts";
import { onRequestPost as correctHandler } from "../functions/api/matches/[id]/score/correction.ts";
import { onRequestPost as scoreHandler } from "../functions/api/matches/[id]/score.ts";
import { onRequestPost as voidHandler } from "../functions/api/supervisor/matches/[id]/void.ts";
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
    supervisor: db.seedUser({
      studentId: sid(301),
      name: "Supervisor",
      gender: "female",
      role: "supervisor",
    }),
  };
}

type Players = ReturnType<typeof seedPlayers>;

async function post(
  db: Db,
  handlerFn: unknown,
  user: SeededUser,
  id: number,
  path: string,
  body?: unknown,
) {
  return call(
    handlerFn,
    db,
    await authed(user, {
      url: `http://localhost${path}`,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    id,
  );
}

async function completedMatch(db: Db, players: Players) {
  const created = await call(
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
  assert.equal(created.status, 201);
  const challengeId = (
    (await created.json()) as { challenge: { id: number } }
  ).challenge.id;

  for (const user of [players.p2, players.referee]) {
    const accepted = await post(
      db,
      acceptHandler,
      user,
      challengeId,
      `/api/challenges/${challengeId}/accept`,
    );
    assert.equal(accepted.status, 200);
  }
  const started = await post(
    db,
    startHandler,
    players.referee,
    challengeId,
    `/api/challenges/${challengeId}/start`,
  );
  assert.equal(started.status, 201);
  const matchRow = db.db
    .prepare("SELECT match_id FROM challenges WHERE id = ?")
    .get(challengeId) as unknown as { match_id: number };
  const matchId = matchRow.match_id;

  const submitted = await post(
    db,
    scoreHandler,
    players.referee,
    matchId,
    `/api/matches/${matchId}/score`,
    { team1Score: 11, team2Score: 7 },
  );
  assert.equal(submitted.status, 200);
  return { challengeId, matchId };
}

function ratingOf(db: Db, userId: number) {
  return (
    (db.db
      .prepare(
        "SELECT rating, matches, wins, losses FROM ratings WHERE user_id = ? AND category = 'mens_singles'",
      )
      .get(userId) as
      | { rating: number; matches: number; wins: number; losses: number }
      | undefined) ?? null
  );
}

function kindsOf(db: Db, userId: number): string[] {
  return (
    db.db
      .prepare("SELECT kind FROM rating_adjustments WHERE user_id = ? ORDER BY id ASC")
      .all(userId) as unknown as { kind: string }[]
  ).map((r) => r.kind);
}

function voidCall(db: Db, user: SeededUser, matchId: number, body: unknown) {
  return post(db, voidHandler, user, matchId, `/api/supervisor/matches/${matchId}/void`, body);
}

test("supervisor void reverses ratings/stats, audits, and notifies", async () => {
  const db = createTestDb();
  const players = seedPlayers(db);
  const { matchId } = await completedMatch(db, players);
  assert.equal(ratingOf(db, players.p1.id)?.rating, 1516);

  const response = await voidCall(db, players.supervisor, matchId, {
    reason: "wrong players entered",
  });
  assert.equal(response.status, 200);
  const body = (await response.json()) as {
    challenge: {
      status: string;
      match: { status: string; void_reason: string };
    };
  };
  assert.equal(body.challenge.status, "voided");
  assert.equal(body.challenge.match.status, "voided");
  assert.equal(body.challenge.match.void_reason, "wrong players entered");

  assert.deepEqual(
    (() => {
      const r = ratingOf(db, players.p1.id)!;
      return [r.rating, r.matches, r.wins, r.losses];
    })(),
    [1500, 0, 0, 0],
  );
  assert.deepEqual(
    (() => {
      const r = ratingOf(db, players.p2.id)!;
      return [r.rating, r.matches, r.wins, r.losses];
    })(),
    [1500, 0, 0, 0],
  );
  assert.deepEqual(kindsOf(db, players.p1.id), ["apply", "reversal"]);

  const audit = db.db
    .prepare(
      "SELECT actor_student_id, action, target_id, target_student_id, reason FROM audit_log",
    )
    .all() as unknown as {
    actor_student_id: string;
    action: string;
    target_id: number;
    target_student_id: string;
    reason: string;
  }[];
  assert.equal(audit.length, 1);
  assert.equal(audit[0].action, "match.void");
  assert.equal(audit[0].actor_student_id, players.supervisor.student_id);
  assert.equal(audit[0].target_student_id, `match:${matchId}`);
  assert.equal(audit[0].reason, "wrong players entered");

  const notifs = db.db
    .prepare("SELECT type FROM notifications WHERE user_id = ? AND type = 'match_voided'")
    .all(players.p1.id) as unknown as { type: string }[];
  assert.equal(notifs.length, 1);
});

test("void after a correction unwinds the whole chain to baseline", async () => {
  const db = createTestDb();
  const players = seedPlayers(db);
  const { matchId } = await completedMatch(db, players);

  const corrected = await post(
    db,
    correctHandler,
    players.referee,
    matchId,
    `/api/matches/${matchId}/score/correction`,
    { team1Score: 7, team2Score: 11 },
  );
  assert.equal(corrected.status, 200);
  assert.equal(ratingOf(db, players.p2.id)?.rating, 1516);

  const voided = await voidCall(db, players.supervisor, matchId, {
    reason: "fraud",
  });
  assert.equal(voided.status, 200);
  assert.equal(ratingOf(db, players.p1.id)?.rating, 1500);
  assert.equal(ratingOf(db, players.p1.id)?.matches, 0);
  assert.equal(ratingOf(db, players.p2.id)?.rating, 1500);
  assert.deepEqual(kindsOf(db, players.p1.id), [
    "apply",
    "reversal",
    "apply",
    "reversal",
  ]);
});

test("void guards: supervisor-only, mandatory reason, completed-only, single void", async () => {
  const db = createTestDb();
  const players = seedPlayers(db);
  const { matchId } = await completedMatch(db, players);

  // Non-supervisor.
  assert.equal(
    (await voidCall(db, players.p1, matchId, { reason: "x" })).status,
    403,
  );
  // Missing / blank / overlong reason.
  assert.equal((await voidCall(db, players.supervisor, matchId, {})).status, 400);
  assert.equal(
    (await voidCall(db, players.supervisor, matchId, { reason: "   " })).status,
    400,
  );
  assert.equal(
    (await voidCall(db, players.supervisor, matchId, { reason: "x".repeat(501) })).status,
    400,
  );
  // Unknown field.
  assert.equal(
    (await voidCall(db, players.supervisor, matchId, { reason: "ok", extra: 1 })).status,
    400,
  );
  // Unknown match (valid reason).
  assert.equal(
    (await voidCall(db, players.supervisor, 99999, { reason: "ok" })).status,
    404,
  );

  // Successful void, then second void conflicts.
  assert.equal(
    (await voidCall(db, players.supervisor, matchId, { reason: "bad entry" })).status,
    200,
  );
  assert.equal(
    (await voidCall(db, players.supervisor, matchId, { reason: "again" })).status,
    409,
  );

  // Corrections are locked after void.
  assert.equal(
    (
      await post(db, correctHandler, players.referee, matchId, `/api/matches/${matchId}/score/correction`, {
        team1Score: 12,
        team2Score: 10,
      })
    ).status,
    409,
  );
});

test("voiding a merely-started match is rejected", async () => {
  const db = createTestDb();
  const players = seedPlayers(db);
  const created = await call(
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
  const challengeId = (
    (await created.json()) as { challenge: { id: number } }
  ).challenge.id;
  for (const user of [players.p2, players.referee]) {
    await post(db, acceptHandler, user, challengeId, `/api/challenges/${challengeId}/accept`);
  }
  await post(db, startHandler, players.referee, challengeId, `/api/challenges/${challengeId}/start`);
  const matchId = matchIdOf(db, challengeId);

  assert.equal(
    (await voidCall(db, players.supervisor, matchId, { reason: "stop it" })).status,
    409,
  );
});

function matchIdOf(db: Db, challengeId: number): number {
  const row = db.db
    .prepare("SELECT match_id FROM challenges WHERE id = ?")
    .get(challengeId) as unknown as { match_id: number };
  return row.match_id;
}
