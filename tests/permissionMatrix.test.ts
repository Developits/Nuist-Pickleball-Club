import assert from "node:assert/strict";
import test from "node:test";
import { onRequestPost as acceptHandler } from "../functions/api/challenges/[id]/accept.ts";
import { onRequestPost as startChallengeHandler } from "../functions/api/challenges/[id]/start.ts";
import {
  onRequestPost as createChallengeHandler,
  onRequestGet as listChallengesHandler,
} from "../functions/api/challenges.ts";
import { onRequestPost as rallyHandler } from "../functions/api/fixtures/[id]/rally.ts";
import { onRequestPost as startFixtureHandler } from "../functions/api/fixtures/[id]/start.ts";
import { onRequestGet as leaderboardHandler } from "../functions/api/leaderboard.ts";
import { onRequestGet as meHandler } from "../functions/api/me.ts";
import { onRequestPost as scoreHandler } from "../functions/api/matches/[id]/score.ts";
import { onRequestPost as correctionHandler } from "../functions/api/matches/[id]/score/correction.ts";
import { onRequestPost as voidHandler } from "../functions/api/supervisor/matches/[id]/void.ts";
import { onRequestPost as rolloverHandler } from "../functions/api/supervisor/seasons/rollover.ts";
import { onRequestGet as supervisorUsersHandler } from "../functions/api/supervisor/users.ts";
import { onRequestPost as createTournamentHandler } from "../functions/api/supervisor/tournaments.ts";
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
  params: Record<string, string> = {},
): Promise<Response> {
  const handler = handlerFn as Handler;
  return handler({
    request,
    env: { DB: db.DB, JWT_SECRET: TEST_SECRET },
    params,
  });
}

function jsonPost(user: SeededUser, url: string, body?: unknown) {
  return authed(user, {
    url,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function seedAll(db: Db) {
  return {
    supervisor: db.seedUser({
      studentId: sid(301),
      name: "Supervisor",
      gender: "female",
      role: "supervisor",
    }),
    bannedSupervisor: db.seedUser({
      studentId: sid(302),
      name: "Banned Supervisor",
      gender: "male",
      role: "supervisor",
      status: "banned",
    }),
    a: db.seedUser({ studentId: sid(101), name: "Player A", gender: "male" }),
    b: db.seedUser({ studentId: sid(102), name: "Player B", gender: "male" }),
    referee: db.seedUser({ studentId: sid(201), name: "Referee", gender: "female" }),
    outsider: db.seedUser({ studentId: sid(105), name: "Outsider", gender: "female" }),
    banned: db.seedUser({
      studentId: sid(106),
      name: "Banned",
      gender: "male",
      status: "banned",
    }),
  };
}

test("permission matrix: public reads, session, and supervisor gates", async () => {
  const db = createTestDb();
  const p = seedAll(db);

  // Leaderboard is login-only since the Epic 10 gating decision (DESIGN.md §9):
  // guests 401, banned accounts 403, members 200.
  assert.equal(
    (await call(leaderboardHandler, db, new Request("http://localhost/api/leaderboard"))).status,
    401,
    "guest leaderboard",
  );
  assert.equal(
    (
      await call(
        leaderboardHandler,
        db,
        await authed(p.banned, { url: "http://localhost/api/leaderboard" }),
      )
    ).status,
    403,
    "banned leaderboard",
  );
  assert.equal(
    (
      await call(
        leaderboardHandler,
        db,
        await authed(p.a, { url: "http://localhost/api/leaderboard" }),
      )
    ).status,
    200,
    "member leaderboard",
  );

  // /api/me: guest 401, player/referee/supervisor 200, banned 403.
  assert.equal(
    (await call(meHandler, db, new Request("http://localhost/api/me"))).status,
    401,
    "guest me",
  );
  for (const [label, user] of [
    ["player", p.a],
    ["referee", p.referee],
    ["supervisor", p.supervisor],
  ] as const) {
    assert.equal(
      (await call(meHandler, db, await authed(user, { url: "http://localhost/api/me" }))).status,
      200,
      `${label} me`,
    );
  }
  assert.equal(
    (await call(meHandler, db, await authed(p.banned, { url: "http://localhost/api/me" }))).status,
    403,
    "banned me",
  );

  // Supervisor user list: supervisor 200; player/referee/banned-supervisor 403; guest 401.
  const usersUrl = "http://localhost/api/supervisor/users";
  assert.equal(
    (await call(supervisorUsersHandler, db, new Request(usersUrl))).status,
    401,
    "guest supervisor users",
  );
  for (const [label, user] of [
    ["player", p.a],
    ["referee", p.referee],
    ["banned supervisor", p.bannedSupervisor],
  ] as const) {
    assert.equal(
      (await call(supervisorUsersHandler, db, await authed(user, { url: usersUrl }))).status,
      403,
      `${label} supervisor users`,
    );
  }
  assert.equal(
    (await call(supervisorUsersHandler, db, await authed(p.supervisor, { url: usersUrl }))).status,
    200,
    "supervisor supervisor users",
  );

  // Create challenge: guest 401, banned 403.
  const createBody = {
    format: "singles",
    team1StudentIds: [p.a.student_id],
    team2StudentIds: [p.b.student_id],
    refereeStudentId: p.referee.student_id,
  };
  assert.equal(
    (
      await call(
        createChallengeHandler,
        db,
        new Request("http://localhost/api/challenges", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(createBody),
        }),
      )
    ).status,
    401,
    "guest create challenge",
  );
  assert.equal(
    (
      await call(
        createChallengeHandler,
        db,
        await jsonPost(p.banned, "http://localhost/api/challenges", createBody),
      )
    ).status,
    403,
    "banned create challenge",
  );

  // Tournament creation: player 403.
  assert.equal(
    (
      await call(
        createTournamentHandler,
        db,
        await jsonPost(p.a, "http://localhost/api/supervisor/tournaments", {
          title: "Nope",
          startsOn: "2027-03-10",
          endsOn: "2027-03-10",
          categories: [{ category: "mens_singles" }],
        }),
      )
    ).status,
    403,
    "player create tournament",
  );

  // Season rollover: player 403, supervisor 200.
  assert.equal(
    (
      await call(
        rolloverHandler,
        db,
        await jsonPost(p.a, "http://localhost/api/supervisor/seasons/rollover", {}),
      )
    ).status,
    403,
    "player rollover",
  );
  assert.equal(
    (
      await call(
        rolloverHandler,
        db,
        await jsonPost(p.supervisor, "http://localhost/api/supervisor/seasons/rollover", {}),
      )
    ).status,
    200,
    "supervisor rollover",
  );
});

test("permission matrix: everyday match lifecycle actors", async () => {
  const db = createTestDb();
  const p = seedAll(db);

  // Create by A (player), referee R; B opponent.
  const created = await call(
    createChallengeHandler,
    db,
    await jsonPost(p.a, "http://localhost/api/challenges", {
      format: "singles",
      team1StudentIds: [p.a.student_id],
      team2StudentIds: [p.b.student_id],
      refereeStudentId: p.referee.student_id,
    }),
  );
  assert.equal(created.status, 201);
  const challengeId = ((await created.json()) as { challenge: { id: number } }).challenge.id;

  const accept = async (user: SeededUser) =>
    call(
      acceptHandler,
      db,
      await authed(user, {
        url: `http://localhost/api/challenges/${challengeId}/accept`,
        method: "POST",
      }),
      { id: String(challengeId) },
    );
  assert.equal((await accept(p.outsider)).status, 403, "outsider accept");
  assert.equal((await accept(p.b)).status, 200);
  assert.equal((await accept(p.referee)).status, 200);

  // Start: player 403, supervisor (not assigned referee) 403, referee 201.
  const start = async (user: SeededUser) =>
    call(
      startChallengeHandler,
      db,
      await authed(user, {
        url: `http://localhost/api/challenges/${challengeId}/start`,
        method: "POST",
      }),
      { id: String(challengeId) },
    );
  assert.equal((await start(p.a)).status, 403, "player start");
  assert.equal((await start(p.supervisor)).status, 403, "supervisor start");
  assert.equal((await start(p.referee)).status, 201, "referee start");

  const matchRow = db.db
    .prepare("SELECT match_id FROM challenges WHERE id = ?")
    .get(challengeId) as unknown as { match_id: number };
  const matchId = matchRow.match_id;

  // Score: player 403, supervisor 403, referee 200.
  const score = async (user: SeededUser, body: unknown) =>
    call(
      scoreHandler,
      db,
      await jsonPost(user, `http://localhost/api/matches/${matchId}/score`, body),
      { id: String(matchId) },
    );
  assert.equal(
    (await (await score(p.a, { team1Score: 11, team2Score: 7 })).status),
    403,
    "player score",
  );
  assert.equal(
    (await score(p.supervisor, { team1Score: 11, team2Score: 7 })).status,
    403,
    "supervisor score",
  );
  assert.equal(
    (await score(p.referee, { team1Score: 11, team2Score: 7 })).status,
    200,
    "referee score",
  );

  // Correction: player 403, referee 200.
  const correct = async (user: SeededUser) =>
    call(
      correctionHandler,
      db,
      await jsonPost(user, `http://localhost/api/matches/${matchId}/score/correction`, {
        team1Score: 11,
        team2Score: 9,
      }),
      { id: String(matchId) },
    );
  assert.equal((await correct(p.b)).status, 403, "player correction");
  assert.equal((await correct(p.referee)).status, 200, "referee correction");

  // Void: referee/player 403, supervisor 200.
  const voidCall = async (user: SeededUser) =>
    call(
      voidHandler,
      db,
      await jsonPost(user, `http://localhost/api/supervisor/matches/${matchId}/void`, {
        reason: "matrix void",
      }),
      { id: String(matchId) },
    );
  assert.equal((await voidCall(p.referee)).status, 403, "referee void");
  assert.equal((await voidCall(p.a)).status, 403, "player void");
  assert.equal((await voidCall(p.supervisor)).status, 200, "supervisor void");
});

test("permission matrix: tournament fixture actors", async () => {
  const db = createTestDb();
  const p = seedAll(db);

  // Seed a published tournament with one scheduled fixture (referee = p.referee).
  const tournament = db.db
    .prepare(
      "INSERT INTO tournaments (title, starts_on, ends_on, announcement, venue, status, courts_count, one_game_minutes, best_of_3_minutes, changeover_minutes, created_by, created_at, updated_at) " +
        "VALUES ('Matrix Open', '2027-03-10', '2027-03-10', '', '', 'published', 3, 20, 60, 5, ?, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z') RETURNING id",
    )
    .get(p.supervisor.id) as unknown as { id: number };
  const fixture = db.db
    .prepare(
      "INSERT INTO fixtures (tournament_id, category, round_no, round_label, position, is_third_place, format, court, estimated_start, slot_minutes, status, referee_id, created_at, updated_at) " +
        "VALUES (?, 'mens_singles', 1, 'Semifinal', 1, 0, 'one_game', 1, '2027-03-10T01:00:00.000Z', 25, 'scheduled', ?, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z') RETURNING id",
    )
    .get(tournament.id, p.referee.id) as unknown as { id: number };
  db.db
    .prepare(
      "INSERT INTO fixture_participants (fixture_id, user_id, team, created_at) VALUES (?, ?, 1, '2026-01-01T00:00:00.000Z'), (?, ?, 2, '2026-01-01T00:00:00.000Z')",
    )
    .run(fixture.id, p.a.id, fixture.id, p.b.id);

  const startFixture = async (user: SeededUser) =>
    call(
      startFixtureHandler,
      db,
      await jsonPost(user, `http://localhost/api/fixtures/${fixture.id}/start`, {
        firstServingTeam: 1,
      }),
      { id: String(fixture.id) },
    );
  assert.equal((await startFixture(p.a)).status, 403, "player fixture start");
  assert.equal((await startFixture(p.supervisor)).status, 403, "supervisor fixture start");
  assert.equal((await startFixture(p.referee)).status, 201, "referee fixture start");

  const rallyFixture = async (user: SeededUser) =>
    call(
      rallyHandler,
      db,
      await jsonPost(user, `http://localhost/api/fixtures/${fixture.id}/rally`, {
        winnerTeam: 1,
      }),
      { id: String(fixture.id) },
    );
  assert.equal((await rallyFixture(p.b)).status, 403, "player rally");
  assert.equal((await rallyFixture(p.supervisor)).status, 403, "supervisor rally");
  assert.equal((await rallyFixture(p.referee)).status, 200, "referee rally");

  // Challenge list remains owner-scoped (outsider sees none of the above).
  const list = await call(
    listChallengesHandler,
    db,
    await authed(p.outsider, { url: "http://localhost/api/challenges" }),
  );
  assert.equal(list.status, 200);
  assert.deepEqual(await list.json(), {
    challenges: [],
    hasMore: false,
    counts: { active: 0, completed: 0 },
  });
});
