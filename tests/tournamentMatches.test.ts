import assert from "node:assert/strict";
import test from "node:test";
import { onRequestGet as fixtureHandler } from "../functions/api/fixtures/[id].ts";
import { onRequestPost as rallyHandler } from "../functions/api/fixtures/[id]/rally.ts";
import { onRequestPost as startHandler } from "../functions/api/fixtures/[id]/start.ts";
import { onRequestPost as undoHandler } from "../functions/api/fixtures/[id]/undo.ts";
import { onRequestPost as walkoverHandler } from "../functions/api/fixtures/[id]/walkover.ts";
import { onRequestGet as liveHandler } from "../functions/api/tournaments/[id]/live.ts";
import { getPublicProfile } from "../functions/lib/publicProfile.ts";
import { tournamentLiveVersion } from "../functions/lib/tournamentMatches.ts";
import type { MatchScoringState } from "../src/lib/scoring.ts";
import { signSessionToken } from "../functions/lib/session.ts";
import { createTestDb, TEST_SECRET, type SeededUser } from "./fakeD1.ts";

type Handler = (ctx: unknown) => Promise<Response>;
type Db = ReturnType<typeof createTestDb>;

const sid = (n: number) => `2026${String(n).padStart(8, "0")}`;

async function authed(user: SeededUser, init: RequestInit & { url?: string } = {}) {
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
  return handler({ request, env: { DB: db.DB, JWT_SECRET: TEST_SECRET }, params });
}

async function post(
  db: Db,
  handlerFn: unknown,
  user: SeededUser,
  path: string,
  id: string,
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
    { id },
  );
}

interface Players {
  supervisor: SeededUser;
  a: SeededUser;
  b: SeededUser;
  c: SeededUser;
  d: SeededUser;
  ref1: SeededUser;
  ref2: SeededUser;
}

function seedAll(db: Db): Players {
  return {
    supervisor: db.seedUser({
      studentId: sid(301),
      name: "Supervisor",
      gender: "female",
      role: "supervisor",
    }),
    a: db.seedUser({ studentId: sid(101), name: "A", gender: "male" }),
    b: db.seedUser({ studentId: sid(102), name: "B", gender: "male" }),
    c: db.seedUser({ studentId: sid(103), name: "C", gender: "male" }),
    d: db.seedUser({ studentId: sid(104), name: "D", gender: "male" }),
    ref1: db.seedUser({ studentId: sid(201), name: "Ref One", gender: "female" }),
    ref2: db.seedUser({ studentId: sid(202), name: "Ref Two", gender: "female" }),
  };
}

interface SeedFixtureOpts {
  roundNo: number;
  label: string;
  position: number;
  third?: boolean;
  format?: string;
  team1: number[];
  team2: number[];
  source1?: { fixtureId: number; outcome: string } | null;
  source2?: { fixtureId: number; outcome: string } | null;
  court: number;
  estimatedStart: string;
  slotMinutes: number;
  refereeId: number;
}

function seedTournament(db: Db, players: Players) {
  const tournament = db.db
    .prepare(
      "INSERT INTO tournaments (title, starts_on, ends_on, announcement, venue, status, courts_count, one_game_minutes, best_of_3_minutes, changeover_minutes, created_by, created_at, updated_at) " +
        "VALUES ('Spring Open', '2027-03-10', '2027-03-10', '', '', 'published', 3, 20, 60, 5, ?, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z') RETURNING id",
    )
    .get(players.supervisor.id) as unknown as { id: number };
  db.db
    .prepare(
      "INSERT INTO tournament_categories (tournament_id, category, enabled, entry_cap, registration_deadline, created_at) VALUES (?, 'mens_singles', 1, NULL, NULL, '2026-01-01T00:00:00.000Z')",
    )
    .run(tournament.id);
  for (const ref of [players.ref1, players.ref2]) {
    db.db
      .prepare(
        "INSERT INTO referee_roster (tournament_id, user_id, created_at) VALUES (?, ?, '2026-01-01T00:00:00.000Z')",
      )
      .run(tournament.id, ref.id);
  }

  const seed = (opts: SeedFixtureOpts): number => {
    const row = db.db
      .prepare(
        "INSERT INTO fixtures (tournament_id, category, round_no, round_label, position, is_third_place, format, " +
          "team1_source_fixture_id, team1_source_outcome, team2_source_fixture_id, team2_source_outcome, court, estimated_start, slot_minutes, status, referee_id, created_at, updated_at) " +
          "VALUES (?, 'mens_singles', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z') RETURNING id",
      )
      .get(
        tournament.id,
        opts.roundNo,
        opts.label,
        opts.position,
        opts.third ? 1 : 0,
        opts.format ?? "one_game",
        opts.source1?.fixtureId ?? null,
        opts.source1?.outcome ?? null,
        opts.source2?.fixtureId ?? null,
        opts.source2?.outcome ?? null,
        opts.court,
        opts.estimatedStart,
        opts.slotMinutes,
        opts.refereeId,
      ) as unknown as { id: number };
    for (const [team, ids] of [
      [1, opts.team1],
      [2, opts.team2],
    ] as const) {
      for (const userId of ids) {
        db.db
          .prepare(
            "INSERT INTO fixture_participants (fixture_id, user_id, team, created_at) VALUES (?, ?, ?, '2026-01-01T00:00:00.000Z')",
          )
          .run(row.id, userId, team);
      }
    }
    return row.id;
  };

  const sf1 = seed({
    roundNo: 1,
    label: "Semifinal",
    position: 1,
    team1: [players.a.id],
    team2: [players.d.id],
    court: 1,
    estimatedStart: "2027-03-10T01:00:00.000Z",
    slotMinutes: 25,
    refereeId: players.ref1.id,
  });
  const sf2 = seed({
    roundNo: 1,
    label: "Semifinal",
    position: 2,
    team1: [players.b.id],
    team2: [players.c.id],
    court: 2,
    estimatedStart: "2027-03-10T01:00:00.000Z",
    slotMinutes: 25,
    refereeId: players.ref2.id,
  });
  const final = seed({
    roundNo: 2,
    label: "Final",
    position: 1,
    format: "best_of_3",
    team1: [],
    team2: [],
    source1: { fixtureId: sf1, outcome: "winner" },
    source2: { fixtureId: sf2, outcome: "winner" },
    court: 1,
    estimatedStart: "2027-03-10T02:00:00.000Z",
    slotMinutes: 65,
    refereeId: players.ref1.id,
  });
  const third = seed({
    roundNo: 2,
    label: "3rd-place match",
    position: 1,
    third: true,
    format: "best_of_3",
    team1: [],
    team2: [],
    source1: { fixtureId: sf1, outcome: "loser" },
    source2: { fixtureId: sf2, outcome: "loser" },
    court: 2,
    estimatedStart: "2027-03-10T02:00:00.000Z",
    slotMinutes: 65,
    refereeId: players.ref2.id,
  });

  return { tournamentId: tournament.id, sf1, sf2, final, third };
}

interface LivePayload {
  fixture: { id: number; status: string; winner_team: number | null };
  state: MatchScoringState | null;
  games: { game_no: number; team1_score: number; team2_score: number; winner_team: number | null }[];
  serving: { team: number; playerUserId: number } | null;
}

async function rally(
  db: Db,
  ref: SeededUser,
  fixtureId: number,
  winnerTeam: number,
  clientKey?: string,
): Promise<Response> {
  return post(db, rallyHandler, ref, `/api/fixtures/${fixtureId}/rally`, String(fixtureId), {
    winnerTeam,
    ...(clientKey ? { clientKey } : {}),
  });
}

async function rallyTimes(
  db: Db,
  ref: SeededUser,
  fixtureId: number,
  winnerTeam: number,
  times: number,
): Promise<LivePayload> {
  let payload: LivePayload | null = null;
  for (let i = 0; i < times; i++) {
    const response = await rally(db, ref, fixtureId, winnerTeam);
    assert.equal(response.status, 200);
    payload = (await response.json()) as LivePayload;
  }
  return payload!;
}

test("start guards: assigned referee only, valid first server, teams decided", async () => {
  const db = createTestDb();
  const players = seedAll(db);
  const { sf1, final } = seedTournament(db, players);

  // Rally before start.
  assert.equal((await rally(db, players.ref1, sf1, 1)).status, 409);
  // Non-referee start.
  assert.equal(
    (
      await post(db, startHandler, players.a, `/api/fixtures/${sf1}/start`, String(sf1), {
        firstServingTeam: 1,
      })
    ).status,
    403,
  );
  // Invalid first serving team.
  assert.equal(
    (
      await post(db, startHandler, players.ref1, `/api/fixtures/${sf1}/start`, String(sf1), {
        firstServingTeam: 3,
      })
    ).status,
    400,
  );
  // Final cannot start before semifinal winners exist.
  assert.equal(
    (
      await post(db, startHandler, players.ref1, `/api/fixtures/${final}/start`, String(final), {
        firstServingTeam: 1,
      })
    ).status,
    409,
  );

  const started = await post(
    db,
    startHandler,
    players.ref1,
    `/api/fixtures/${sf1}/start`,
    String(sf1),
    { firstServingTeam: 2 },
  );
  assert.equal(started.status, 201);

  // Fixture detail: outsider forbidden, assigned referee sees live state.
  const outsiderView = await call(
    fixtureHandler,
    db,
    await authed(players.b, { url: `http://localhost/api/fixtures/${sf1}` }),
    { id: String(sf1) },
  );
  assert.equal(outsiderView.status, 403);
  const refereeView = await call(
    fixtureHandler,
    db,
    await authed(players.ref1, { url: `http://localhost/api/fixtures/${sf1}` }),
    { id: String(sf1) },
  );
  assert.equal(refereeView.status, 200);
  const payload = (await started.json()) as LivePayload;
  assert.equal(payload.fixture.status, "live");
  assert.equal(payload.serving?.team, 2);

  const tournament = db.db
    .prepare("SELECT status FROM tournaments")
    .get() as unknown as { status: string };
  assert.equal(tournament.status, "live");
});

test("live rallies: side-out scoring, undo, completion advances the winner", async () => {
  const db = createTestDb();
  const players = seedAll(db);
  const { sf1, final } = seedTournament(db, players);

  await post(db, startHandler, players.ref1, `/api/fixtures/${sf1}/start`, String(sf1), {
    firstServingTeam: 1,
  });

  // Team 2 wins the rally while receiving: side-out, no score.
  let payload = await rallyTimes(db, players.ref1, sf1, 2, 1);
  assert.deepEqual(payload.state?.games[0].scores, [0, 0]);
  assert.equal(payload.serving?.team, 2);

  // Team 2 scores, then team 1 side-outs back.
  payload = await rallyTimes(db, players.ref1, sf1, 2, 1);
  assert.deepEqual(payload.state?.games[0].scores, [0, 1]);
  payload = await rallyTimes(db, players.ref1, sf1, 1, 1);
  assert.deepEqual(payload.state?.games[0].scores, [0, 1]);
  assert.equal(payload.serving?.team, 1);

  // Undo pops the side-out rally: serving team is 2 again, scores unchanged.
  const undone = await post(
    db,
    undoHandler,
    players.ref1,
    `/api/fixtures/${sf1}/undo`,
    String(sf1),
    {},
  );
  assert.equal(undone.status, 200);
  const undoPayload = (await undone.json()) as LivePayload;
  assert.equal(undoPayload.serving?.team, 2);
  assert.deepEqual(undoPayload.state?.games[0].scores, [0, 1]);

  // Team 1 wins out: side-out then 11 serving points (11-1 final).
  await rallyTimes(db, players.ref1, sf1, 1, 1); // side-out to team 1
  payload = await rallyTimes(db, players.ref1, sf1, 1, 11);
  assert.equal(payload.fixture.status, "completed");
  assert.equal(payload.fixture.winner_team, 1);
  assert.deepEqual(payload.state?.games[0].scores, [11, 1]);

  // Winner (A) advanced into the final as team 1; loser (D) into 3rd place.
  const finalPlayers = db.db
    .prepare(
      "SELECT user_id, team FROM fixture_participants WHERE fixture_id = ? ORDER BY team ASC, rowid ASC",
    )
    .all(final) as unknown as { user_id: number; team: number }[];
  assert.deepEqual(
    finalPlayers.map((p) => ({ user_id: p.user_id, team: p.team })),
    [{ user_id: players.a.id, team: 1 }],
  );

  // Undo after completion is locked.
  assert.equal(
    (
      await post(db, undoHandler, players.ref1, `/api/fixtures/${sf1}/undo`, String(sf1), {})
    ).status,
    409,
  );
  // Rally after completion is locked.
  assert.equal((await rally(db, players.ref1, sf1, 1)).status, 409);
});

test("walkover advances the winner; double walkover auto-advances the opponent and completes the tournament", async () => {
  const db = createTestDb();
  const players = seedAll(db);
  const { tournamentId, sf1, sf2, final, third } = seedTournament(db, players);

  // SF2: C (team 2) wins by walkover before it starts.
  const wo = await post(db, walkoverHandler, players.ref2, `/api/fixtures/${sf2}/walkover`, String(sf2), {
    winnerTeam: 2,
  });
  assert.equal(wo.status, 200);
  const woBody = (await wo.json()) as LivePayload;
  assert.equal(woBody.fixture.status, "walkover");
  assert.equal(woBody.fixture.winner_team, 2);

  const finalAfterWo = db.db
    .prepare(
      "SELECT user_id, team FROM fixture_participants WHERE fixture_id = ? ORDER BY team ASC",
    )
    .all(final) as unknown as { user_id: number; team: number }[];
  assert.deepEqual(
    finalAfterWo.map((p) => ({ user_id: p.user_id, team: p.team })),
    [{ user_id: players.c.id, team: 2 }],
  );

  // Both-winner-and-double validation.
  const bothResp = await post(db, walkoverHandler, players.ref1, `/api/fixtures/${sf1}/walkover`, String(sf1), {
    winnerTeam: 1,
    doubleWalkover: true,
  });
  assert.equal(bothResp.status, 400);

  // SF1: double walkover (neither shows). Final's team-1 slot is foreclosed,
  // so C auto-advances as champion; SF1 loser slot in the 3rd-place match is
  // foreclosed so B (SF2 loser) takes 3rd by walkover.
  const dbl = await post(db, walkoverHandler, players.ref1, `/api/fixtures/${sf1}/walkover`, String(sf1), {
    doubleWalkover: true,
  });
  assert.equal(dbl.status, 200);

  const finalRow = db.db
    .prepare("SELECT status, winner_team FROM fixtures WHERE id = ?")
    .get(final) as unknown as { status: string; winner_team: number | null };
  assert.equal(finalRow.status, "walkover");
  assert.equal(finalRow.winner_team, 2);

  const thirdRow = db.db
    .prepare("SELECT status, winner_team FROM fixtures WHERE id = ?")
    .get(third) as unknown as { status: string; winner_team: number | null };
  assert.equal(thirdRow.status, "walkover");
  assert.equal(thirdRow.winner_team, 2);

  const tournamentRow = db.db
    .prepare("SELECT status FROM tournaments WHERE id = ?")
    .get(tournamentId) as unknown as { status: string };
  assert.equal(tournamentRow.status, "completed");

  // Walkover audit rows exist.
  const audits = db.db
    .prepare("SELECT action FROM audit_log WHERE action LIKE 'fixture.%' ORDER BY id ASC")
    .all() as unknown as { action: string }[];
  assert.deepEqual(
    audits.map((a) => a.action),
    ["fixture.walkover", "fixture.double_walkover"],
  );

  // Trophies: C champion, B third place; rankings untouched (no ratings rows).
  const cProfile = await getPublicProfile({ DB: db.DB }, String(players.c.id));
  assert.equal(cProfile.ok, true);
  if (cProfile.ok) {
    assert.deepEqual(cProfile.profile.trophies, [
      {
        tournamentId,
        tournamentTitle: "Spring Open",
        category: "mens_singles",
        placement: "champion",
      },
    ]);
    assert.deepEqual(cProfile.profile.categories, []);
  }
  const bProfile = await getPublicProfile({ DB: db.DB }, String(players.b.id));
  assert.equal(bProfile.ok, true);
  if (bProfile.ok) {
    assert.deepEqual(bProfile.profile.trophies, [
      {
        tournamentId,
        tournamentTitle: "Spring Open",
        category: "mens_singles",
        placement: "third_place",
      },
    ]);
  }
  const ratings = db.db
    .prepare("SELECT COUNT(*) AS n FROM ratings")
    .get() as unknown as { n: number };
  assert.equal(ratings.n, 0);
});

test("live endpoint exposes scoreboard state to members and rejects guests", async () => {
  const db = createTestDb();
  const players = seedAll(db);
  const { tournamentId, sf1 } = seedTournament(db, players);
  await post(db, startHandler, players.ref1, `/api/fixtures/${sf1}/start`, String(sf1), {
    firstServingTeam: 1,
  });
  await rallyTimes(db, players.ref1, sf1, 1, 3);

  const guestResponse = await call(
    liveHandler,
    db,
    new Request(`http://localhost/api/tournaments/${tournamentId}/live`),
    { id: String(tournamentId) },
  );
  assert.equal(guestResponse.status, 401);
  const response = await call(
    liveHandler,
    db,
    await authed(players.a, {
      url: `http://localhost/api/tournaments/${tournamentId}/live`,
    }),
    { id: String(tournamentId) },
  );
  assert.equal(response.status, 200);
  const body = (await response.json()) as {
    fixtures: {
      id: number;
      status: string;
      court: number | null;
      games: { team1_score: number; team2_score: number }[];
      serving: { team: number } | null;
    }[];
  };
  const live = body.fixtures.find((f) => f.id === sf1)!;
  assert.equal(live.status, "live");
  assert.deepEqual(live.games[0], {
    game_no: 1,
    team1_score: 3,
    team2_score: 0,
    winner_team: null,
  });
  assert.equal(live.serving?.team, 1);
  assert.ok(live.court !== null);
});

test("idempotency: retried clientKey never double-counts a rally or undo", async () => {
  const db = createTestDb();
  const players = seedAll(db);
  const { sf1 } = seedTournament(db, players);
  await post(db, startHandler, players.ref1, `/api/fixtures/${sf1}/start`, String(sf1), {
    firstServingTeam: 1,
  });

  // Same tap retried after a lost response: counted exactly once.
  let response = await rally(db, players.ref1, sf1, 1, "t-tap-1");
  assert.equal(response.status, 200);
  let payload = (await response.json()) as LivePayload;
  assert.deepEqual(payload.state?.games[0].scores, [1, 0]);
  response = await rally(db, players.ref1, sf1, 1, "t-tap-1");
  assert.equal(response.status, 200);
  payload = (await response.json()) as LivePayload;
  assert.deepEqual(payload.state?.games[0].scores, [1, 0]);

  // A different key is a new tap.
  response = await rally(db, players.ref1, sf1, 1, "t-tap-2");
  assert.equal(response.status, 200);
  payload = (await response.json()) as LivePayload;
  assert.deepEqual(payload.state?.games[0].scores, [2, 0]);

  // Undo retried with the same key pops exactly once.
  const undo = () =>
    post(db, undoHandler, players.ref1, `/api/fixtures/${sf1}/undo`, String(sf1), {
      clientKey: "t-undo-1",
    });
  response = await undo();
  assert.equal(response.status, 200);
  payload = (await response.json()) as LivePayload;
  assert.deepEqual(payload.state?.games[0].scores, [1, 0]);
  response = await undo();
  assert.equal(response.status, 200);
  payload = (await response.json()) as LivePayload;
  assert.deepEqual(payload.state?.games[0].scores, [1, 0]);
});

test("live version stamp: stable while idle, moves when a rally lands", async () => {
  const db = createTestDb();
  const players = seedAll(db);
  const { tournamentId, sf1 } = seedTournament(db, players);

  const env = { DB: db.DB };
  const before = await tournamentLiveVersion(env, tournamentId);
  assert.equal(await tournamentLiveVersion(env, tournamentId), before);

  await post(db, startHandler, players.ref1, `/api/fixtures/${sf1}/start`, String(sf1), {
    firstServingTeam: 1,
  });
  const started = await tournamentLiveVersion(env, tournamentId);
  assert.notEqual(started, before);
  assert.equal(await tournamentLiveVersion(env, tournamentId), started);

  await rallyTimes(db, players.ref1, sf1, 1, 1);
  assert.notEqual(await tournamentLiveVersion(env, tournamentId), started);
});
