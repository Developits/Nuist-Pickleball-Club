import assert from "node:assert/strict";
import test from "node:test";
import { onRequestPost as acceptHandler } from "../functions/api/challenges/[id]/accept.ts";
import { onRequestPost as startHandler } from "../functions/api/challenges/[id]/start.ts";
import { onRequestPost as createHandler } from "../functions/api/challenges.ts";
import { onRequestPost as submitHandler } from "../functions/api/matches/[id]/score.ts";
import { onRequestGet as getScoringHandler } from "../functions/api/matches/[id]/scoring.ts";
import { onRequestPost as setupHandler } from "../functions/api/matches/[id]/scoring/setup.ts";
import { onRequestPost as rallyHandler } from "../functions/api/matches/[id]/scoring/rally.ts";
import { onRequestPost as undoHandler } from "../functions/api/matches/[id]/scoring/undo.ts";
import { signSessionToken } from "../functions/lib/session.ts";
import { createTestDb, TEST_SECRET, type SeededUser } from "./fakeD1.ts";

type Handler = (ctx: unknown) => Promise<Response>;
type Db = ReturnType<typeof createTestDb>;

const sid = (n: number) => `2026${String(n).padStart(8, "0")}`;

async function authed(user: SeededUser, init: RequestInit & { url?: string }): Promise<Request> {
  const token = await signSessionToken({ id: user.id, role: user.role }, TEST_SECRET);
  const url = init.url?.startsWith("/") ? `http://localhost${init.url}` : init.url;
  return new Request(url ?? "http://localhost/", {
    method: init.method ?? "GET",
    headers: { Cookie: `session=${token}`, ...(init.headers ?? {}) },
    body: init.body,
  });
}

async function call(
  handlerFn: unknown,
  db: Db,
  request: Request,
  params: Record<string, string> = {},
): Promise<Response> {
  const handler = handlerFn as Handler;
  return handler({ request, env: { DB: db.DB, JWT_SECRET: TEST_SECRET }, params });
}

function post(user: SeededUser, url: string, body: unknown) {
  return authed(user, {
    url,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

interface Players {
  creator: SeededUser;
  partner: SeededUser;
  opp1: SeededUser;
  opp2: SeededUser;
  referee: SeededUser;
}

function seedPlayers(db: Db): Players {
  return {
    creator: db.seedUser({ studentId: sid(101), name: "Creator", gender: "male" }),
    partner: db.seedUser({ studentId: sid(102), name: "Partner", gender: "male" }),
    opp1: db.seedUser({ studentId: sid(103), name: "Opponent One", gender: "male" }),
    opp2: db.seedUser({ studentId: sid(104), name: "Opponent Two", gender: "male" }),
    referee: db.seedUser({ studentId: sid(201), name: "Referee", gender: "female" }),
  };
}

/** Create + accept-all + start a mens_doubles challenge; returns match id. */
async function startedMatch(db: Db, players: Players): Promise<number> {
  const created = await call(
    createHandler,
    db,
    await post(players.creator, "http://localhost/api/challenges", {
      format: "doubles",
      category: "mens_doubles",
      team1StudentIds: [players.creator.student_id, players.partner.student_id],
      team2StudentIds: [players.opp1.student_id, players.opp2.student_id],
      refereeStudentId: players.referee.student_id,
    }),
  );
  assert.equal(created.status, 201);
  const challengeId = ((await created.json()) as { challenge: { id: number } }).challenge.id;

  for (const user of [players.partner, players.opp1, players.opp2, players.referee]) {
    const accepted = await call(
      acceptHandler,
      db,
      await post(user, `http://localhost/api/challenges/${challengeId}/accept`, {}),
      { id: String(challengeId) },
    );
    assert.equal(accepted.status, 200);
  }

  const started = await call(
    startHandler,
    db,
    await post(players.referee, `http://localhost/api/challenges/${challengeId}/start`, {}),
    { id: String(challengeId) },
  );
  assert.equal(started.status, 201);
  const matchId = ((await started.json()) as { challenge: { match_id: number } }).challenge.match_id;
  assert.ok(matchId > 0);
  return matchId;
}

function validSetup(players: Players) {
  return {
    tossCallTeam: 1,
    tossResult: "heads",
    tossWinnerTeam: 1,
    winnerChoice: "serve",
    firstServingTeam: 1,
    team1Side: "left" as const,
    team1FirstServerId: players.partner.id,
    team2FirstServerId: players.opp2.id,
  };
}

async function setupMatch(db: Db, players: Players, matchId: number) {
  const response = await call(
    setupHandler,
    db,
    await post(players.referee, `/api/matches/${matchId}/scoring/setup`, validSetup(players)),
    { id: String(matchId) },
  );
  assert.equal(response.status, 200);
  return (await response.json()) as { scoring: Record<string, unknown> };
}

test("setup: validation, first server is the picked player, state visible to participants only", async () => {
  const db = createTestDb();
  const players = seedPlayers(db);
  const matchId = await startedMatch(db, players);
  const outsider = db.seedUser({ studentId: sid(105), name: "Outsider", gender: "female" });

  // Non-referee cannot rally before setup / at all.
  const playerRally = await call(
    rallyHandler,
    db,
    await post(players.creator, `/api/matches/${matchId}/scoring/rally`, { winnerTeam: 1 }),
    { id: String(matchId) },
  );
  assert.equal(playerRally.status, 403);

  // Rally before setup conflicts.
  const earlyRally = await call(
    rallyHandler,
    db,
    await post(players.referee, `/api/matches/${matchId}/scoring/rally`, { winnerTeam: 1 }),
    { id: String(matchId) },
  );
  assert.equal(earlyRally.status, 409);

  // Inconsistent toss winner rejected.
  const badWinner = await call(
    setupHandler,
    db,
    await post(players.referee, `/api/matches/${matchId}/scoring/setup`, {
      ...validSetup(players),
      tossWinnerTeam: 2,
    }),
    { id: String(matchId) },
  );
  assert.equal(badWinner.status, 400);

  // First server from the wrong team rejected.
  const badServer = await call(
    setupHandler,
    db,
    await post(players.referee, `/api/matches/${matchId}/scoring/setup`, {
      ...validSetup(players),
      team1FirstServerId: players.opp1.id,
    }),
    { id: String(matchId) },
  );
  assert.equal(badServer.status, 400);

  const { scoring } = await setupMatch(db, players, matchId);
  assert.equal(scoring.servingTeam, 1);
  assert.equal(scoring.servingPlayerId, players.partner.id);
  assert.equal(scoring.serverNumber, 2);
  assert.deepEqual(scoring.announcement, [0, 0, 2]);
  assert.equal(scoring.teamOnLeft, 1);

  // Second setup conflicts.
  const again = await call(
    setupHandler,
    db,
    await post(players.referee, `/api/matches/${matchId}/scoring/setup`, validSetup(players)),
    { id: String(matchId) },
  );
  assert.equal(again.status, 409);

  // Outsider cannot read scoring state.
  const outsiderRead = await call(
    getScoringHandler,
    db,
    await authed(outsider, { url: `/api/matches/${matchId}/scoring` }),
    { id: String(matchId) },
  );
  assert.equal(outsiderRead.status, 403);
});

async function rally(
  db: Db,
  players: Players,
  matchId: number,
  winnerTeam: 1 | 2,
  clientKey?: string,
) {
  const response = await call(
    rallyHandler,
    db,
    await post(players.referee, `/api/matches/${matchId}/scoring/rally`, {
      winnerTeam,
      ...(clientKey ? { clientKey } : {}),
    }),
    { id: String(matchId) },
  );
  assert.equal(response.status, 200);
  return ((await response.json()) as { scoring: Record<string, unknown> }).scoring;
}

test("rallies: scoring, serve rotation, side switch at 6, undo latch, completion, submit cross-check", async () => {
  const db = createTestDb();
  const players = seedPlayers(db);
  const matchId = await startedMatch(db, players);
  await setupMatch(db, players, matchId);

  // Team 1 serving: partner (picked first server) keeps serving while winning.
  let scoring = await rally(db, players, matchId, 1);
  assert.deepEqual(scoring.scores, [1, 0]);
  assert.equal(scoring.servingPlayerId, players.partner.id);

  // First server (at 0-0-2) faults: side-out straight to team 2, whose
  // picked first server (opp2) serves as server 1.
  scoring = await rally(db, players, matchId, 2);
  assert.deepEqual(scoring.scores, [1, 0]);
  assert.equal(scoring.servingTeam, 2);
  assert.equal(scoring.servingPlayerId, players.opp2.id);
  assert.equal(scoring.serverNumber, 1);
  assert.deepEqual(scoring.announcement, [0, 1, 1]);

  // Team 2 converts its first serve possession.
  scoring = await rally(db, players, matchId, 2);
  assert.deepEqual(scoring.scores, [1, 1]);
  assert.equal(scoring.servingPlayerId, players.opp2.id);

  // Team 2 wins 5 more rallies on serve: 6-1, side switch latches.
  for (let i = 0; i < 5; i += 1) scoring = await rally(db, players, matchId, 2);
  assert.deepEqual(scoring.scores, [1, 6]);
  assert.equal(scoring.sidesSwitched, true);
  assert.equal(scoring.teamOnLeft, 2);

  // Undo the 6th point: score back to 5, but sides stay switched.
  const undone = await call(
    undoHandler,
    db,
    await post(players.referee, `/api/matches/${matchId}/scoring/undo`, {}),
    { id: String(matchId) },
  );
  assert.equal(undone.status, 200);
  scoring = ((await undone.json()) as { scoring: Record<string, unknown> }).scoring;
  assert.deepEqual(scoring.scores, [1, 5]);
  assert.equal(scoring.sidesSwitched, true);
  assert.equal(scoring.teamOnLeft, 2);

  // Finish: team 2 wins out to 11-1.
  for (let i = 0; i < 6; i += 1) scoring = await rally(db, players, matchId, 2);
  assert.deepEqual(scoring.scores, [1, 11]);
  assert.equal(scoring.complete, true);
  assert.equal(scoring.winnerTeam, 2);

  // No more rallies after completion.
  const late = await call(
    rallyHandler,
    db,
    await post(players.referee, `/api/matches/${matchId}/scoring/rally`, { winnerTeam: 1 }),
    { id: String(matchId) },
  );
  assert.equal(late.status, 409);

  // Submit with wrong score rejected; right score completes the match.
  const wrong = await call(
    submitHandler,
    db,
    await post(players.referee, `/api/matches/${matchId}/score`, {
      team1Score: 11,
      team2Score: 1,
    }),
    { id: String(matchId) },
  );
  assert.equal(wrong.status, 400);

  const right = await call(
    submitHandler,
    db,
    await post(players.referee, `/api/matches/${matchId}/score`, {
      team1Score: 1,
      team2Score: 11,
    }),
    { id: String(matchId) },
  );
  assert.equal(right.status, 200);
});

test("idempotency: retried clientKey never double-counts a rally or undo", async () => {
  const db = createTestDb();
  const players = seedPlayers(db);
  const matchId = await startedMatch(db, players);
  await setupMatch(db, players, matchId);

  // Same tap retried after a lost response: counted exactly once.
  let scoring = await rally(db, players, matchId, 1, "tap-1");
  assert.deepEqual(scoring.scores, [1, 0]);
  assert.equal(scoring.rallyCount, 1);
  scoring = await rally(db, players, matchId, 1, "tap-1");
  assert.deepEqual(scoring.scores, [1, 0]);
  assert.equal(scoring.rallyCount, 1);

  // A different key is a new tap.
  scoring = await rally(db, players, matchId, 1, "tap-2");
  assert.deepEqual(scoring.scores, [2, 0]);
  assert.equal(scoring.rallyCount, 2);

  // Malformed keys are rejected, never stored.
  const bad = await call(
    rallyHandler,
    db,
    await post(players.referee, `/api/matches/${matchId}/scoring/rally`, {
      winnerTeam: 1,
      clientKey: "not a valid key!",
    }),
    { id: String(matchId) },
  );
  assert.equal(bad.status, 400);

  // Undo retried with the same key pops exactly once.
  const undo = async (clientKey: string) =>
    call(
      undoHandler,
      db,
      await post(players.referee, `/api/matches/${matchId}/scoring/undo`, { clientKey }),
      { id: String(matchId) },
    );
  const first = await undo("undo-1");
  assert.equal(first.status, 200);
  scoring = ((await first.json()) as { scoring: Record<string, unknown> }).scoring;
  assert.deepEqual(scoring.scores, [1, 0]);
  const retry = await undo("undo-1");
  assert.equal(retry.status, 200);
  scoring = ((await retry.json()) as { scoring: Record<string, unknown> }).scoring;
  assert.deepEqual(scoring.scores, [1, 0]);
  assert.equal(scoring.rallyCount, 1);
});
