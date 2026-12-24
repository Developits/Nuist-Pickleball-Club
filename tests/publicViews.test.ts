import assert from "node:assert/strict";
import test from "node:test";
import { onRequestGet as leaderboardHandler } from "../functions/api/leaderboard.ts";
import { onRequestGet as profileHandler } from "../functions/api/players/[id]/profile.ts";
import { onRequestGet as recentHandler } from "../functions/api/results/recent.ts";
import { onRequestGet as seasonsHandler } from "../functions/api/seasons.ts";
import { signSessionToken } from "../functions/lib/session.ts";
import { seasonPeriodForInstant } from "../src/lib/season.ts";
import { createTestDb, TEST_SECRET, type SeededUser } from "./fakeD1.ts";

type Handler = (ctx: unknown) => Promise<Response>;
type Db = ReturnType<typeof createTestDb>;

async function get(
  handlerFn: unknown,
  db: Db,
  url: string,
  params: Record<string, string> = {},
  authUser?: SeededUser,
): Promise<Response> {
  const handler = handlerFn as Handler;
  const headers: Record<string, string> = {};
  if (authUser) {
    const token = await signSessionToken(
      { id: authUser.id, role: authUser.role },
      TEST_SECRET,
    );
    headers.Cookie = `session=${token}`;
  }
  return handler({
    request: new Request(url, { headers }),
    env: { DB: db.DB, JWT_SECRET: TEST_SECRET },
    params,
  });
}

function seedSeason(db: Db, startsOn: string, endsOn: string, label: string, isCurrent: number) {
  db.db
    .prepare(
      "INSERT INTO seasons (label, starts_on, ends_on, is_current) VALUES (?, ?, ?, ?)",
    )
    .run(label, startsOn, endsOn, isCurrent);
  const row = db.db
    .prepare("SELECT id FROM seasons WHERE starts_on = ?")
    .get(startsOn) as unknown as { id: number };
  return row.id;
}

function seedRating(
  db: Db,
  userId: number,
  seasonId: number,
  category: string,
  rating: number,
  matches: number,
  wins: number,
) {
  db.db
    .prepare(
      "INSERT INTO ratings (user_id, season_id, category, rating, matches, wins, losses) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .run(userId, seasonId, category, rating, matches, wins, matches - wins);
}

function seedUsers(db: Db) {
  return {
    a: db.seedUser({ studentId: "202600000101", name: "Player A", gender: "male" }),
    b: db.seedUser({ studentId: "202600000102", name: "Player B", gender: "male" }),
    c: db.seedUser({ studentId: "202600000103", name: "Player C", gender: "male" }),
    d: db.seedUser({ studentId: "202600000104", name: "Player D", gender: "male" }),
    banned: db.seedUser({
      studentId: "202600000105",
      name: "Banned E",
      gender: "male",
      status: "banned",
    }),
    referee: db.seedUser({ studentId: "202600000201", name: "Referee", gender: "female" }),
  };
}

function seedCurrentSeasonRatings(db: Db, players: ReturnType<typeof seedUsers>) {
  const period = seasonPeriodForInstant(new Date());
  const seasonId = seedSeason(db, period.startsOn, period.endsOn, period.label, 1);
  seedRating(db, players.a.id, seasonId, "mens_singles", 1600, 10, 8);
  seedRating(db, players.b.id, seasonId, "mens_singles", 1500, 20, 10);
  seedRating(db, players.d.id, seasonId, "mens_singles", 1500, 5, 3);
  seedRating(db, players.c.id, seasonId, "mens_singles", 1700, 4, 4);
  seedRating(db, players.banned.id, seasonId, "mens_singles", 2000, 20, 20);
  return { seasonId, period };
}

function seedMatch(
  db: Db,
  players: ReturnType<typeof seedUsers>,
  opts: {
    status: string;
    winnerTeam: number | null;
    submittedAt: string | null;
    voidReason?: string;
  },
): number {
  const challenge = db.db
    .prepare(
      "INSERT INTO challenges (format, category, status, created_by, referee_id, expires_at, created_at, updated_at) " +
        "VALUES ('singles', 'mens_singles', 'completed', ?, ?, '2999-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z') RETURNING id",
    )
    .get(players.a.id, players.referee.id) as unknown as { id: number };
  const match = db.db
    .prepare(
      "INSERT INTO matches (challenge_id, category, status, referee_id, submitted_at, voided_at, void_reason, created_at, updated_at) " +
        "VALUES (?, 'mens_singles', ?, ?, ?, ?, ?, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z') RETURNING id",
    )
    .get(
      challenge.id,
      opts.status,
      players.referee.id,
      opts.submittedAt,
      opts.status === "voided" ? opts.submittedAt : null,
      opts.voidReason ?? null,
    ) as unknown as { id: number };
  db.db
    .prepare(
      "INSERT INTO match_participants (match_id, user_id, team) VALUES (?, ?, 1), (?, ?, 2)",
    )
    .run(match.id, players.a.id, match.id, players.b.id);
  if (opts.winnerTeam !== null) {
    db.db
      .prepare(
        "INSERT INTO game_records (match_id, game_no, team1_score, team2_score, winner_team, correction_count, created_at, updated_at) " +
          "VALUES (?, 1, 11, 7, ?, 0, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')",
      )
      .run(match.id, opts.winnerTeam);
  }
  return match.id;
}

interface LeaderboardBody {
  season: { id: number | null; label: string };
  category: string;
  ranked: {
    user_id: number;
    rating: number;
    matches: number;
    win_rate: number;
    tier: string;
    rank: number | null;
  }[];
  provisional: LeaderboardBody["ranked"];
}

test("leaderboard: ranked ordering, provisional below, banned excluded, win rates", async () => {
  const db = createTestDb();
  const players = seedUsers(db);
  seedCurrentSeasonRatings(db, players);

  const response = await get(
    leaderboardHandler,
    db,
    "http://localhost/api/leaderboard?category=mens_singles",
    {},
    players.a,
  );
  // Guests are now gated out (login-only surfaces, DESIGN.md §9).
  assert.equal(
    (
      await get(
        leaderboardHandler,
        db,
        "http://localhost/api/leaderboard?category=mens_singles",
      )
    ).status,
    401,
  );
  assert.equal(response.status, 200);
  const body = (await response.json()) as LeaderboardBody;

  assert.deepEqual(
    body.ranked.map((r) => [r.user_id, r.rank]),
    [
      [players.a.id, 1],
      [players.b.id, 2],
      [players.d.id, 3],
    ],
  );
  assert.equal(body.ranked[0].win_rate, 0.8);
  assert.equal(body.ranked[0].tier, "ranked");
  assert.deepEqual(
    body.provisional.map((r) => [r.user_id, r.rank, r.tier]),
    [[players.c.id, null, "provisional"]],
  );
  assert.ok(![...body.ranked, ...body.provisional].some((r) => r.user_id === players.banned.id));
});

test("leaderboard: explicit past season, invalid category/season handling", async () => {
  const db = createTestDb();
  const players = seedUsers(db);
  seedCurrentSeasonRatings(db, players);
  const oldSeasonId = seedSeason(db, "2025-09-01", "2026-02-28", "2025–2026 Fall", 0);
  seedRating(db, players.a.id, oldSeasonId, "mens_singles", 1550, 12, 9);

  const oldResponse = await get(
    leaderboardHandler,
    db,
    `http://localhost/api/leaderboard?category=mens_singles&seasonId=${oldSeasonId}`,
    {},
    players.a,
  );
  assert.equal(oldResponse.status, 200);
  const oldBody = (await oldResponse.json()) as LeaderboardBody;
  assert.equal(oldBody.season.id, oldSeasonId);
  assert.deepEqual(oldBody.ranked.map((r) => r.rating), [1550]);

  assert.equal(
    (await get(leaderboardHandler, db, "http://localhost/api/leaderboard?category=open", {}, players.a)).status,
    400,
  );
  assert.equal(
    (await get(leaderboardHandler, db, "http://localhost/api/leaderboard?seasonId=abc", {}, players.a)).status,
    400,
  );
  assert.equal(
    (await get(leaderboardHandler, db, "http://localhost/api/leaderboard?seasonId=99999", {}, players.a)).status,
    404,
  );
});

interface ProfileBody {
  player: { id: number; name: string };
  currentSeason: { label: string };
  categories: {
    category: string;
    rating: number;
    tier: string;
    rank: number | null;
    win_rate: number;
  }[];
  archivedSeasons: {
    season: { label: string };
    categories: { category: string; rating: number; win_rate: number }[];
  }[];
  matches: {
    match_id: number;
    status: string;
    won: boolean | null;
    players: { user_id: number; team: number }[];
  }[];
  matchPagination: {
    offset: number;
    limit: number;
    total: number;
    hasMore: boolean;
    nextOffset: number | null;
  };
  trophies: unknown[];
}

test("public profile: current cards+rank, archive, history outcomes; banned/missing 404", async () => {
  const db = createTestDb();
  const players = seedUsers(db);
  const { seasonId } = seedCurrentSeasonRatings(db, players);
  seedRating(db, players.a.id, seasonId, "mixed_doubles", 1400, 3, 1);

  const oldSeasonId = seedSeason(db, "2025-09-01", "2026-02-28", "2025–2026 Fall", 0);
  db.db
    .prepare(
      "INSERT INTO season_archive (user_id, season_id, category, rating, matches, wins, losses) VALUES (?, ?, 'mens_singles', 1550, 12, 9, 3)",
    )
    .run(players.a.id, oldSeasonId);

  const completedId = seedMatch(db, players, {
    status: "completed",
    winnerTeam: 1,
    submittedAt: "2026-12-01T00:00:00.000Z",
  });
  seedMatch(db, players, {
    status: "voided",
    winnerTeam: 2,
    submittedAt: "2026-11-20T00:00:00.000Z",
    voidReason: "wrong players",
  });
  seedMatch(db, players, {
    status: "started",
    winnerTeam: null,
    submittedAt: null,
  });

  const response = await get(
    profileHandler,
    db,
    `http://localhost/api/players/${players.a.id}/profile`,
    { id: String(players.a.id) },
    players.a,
  );
  assert.equal(response.status, 200);
  const body = (await response.json()) as { profile: ProfileBody };
  const profile = body.profile;

  assert.equal(profile.player.id, players.a.id);
  assert.deepEqual(profile.trophies, []);
  assert.deepEqual(
    profile.categories.map((c) => [c.category, c.rating, c.rank, c.tier]),
    [
      ["mens_singles", 1600, 1, "ranked"],
      ["mixed_doubles", 1400, null, "provisional"],
    ],
  );
  assert.equal(profile.archivedSeasons.length, 1);
  assert.equal(profile.archivedSeasons[0].season.label, "2025–2026 Fall");
  assert.equal(profile.archivedSeasons[0].categories[0].win_rate, 0.75);

  // History: completed first (newest), voided outcome null, started excluded.
  assert.equal(profile.matches.length, 2);
  assert.equal(profile.matches[0].match_id, completedId);
  assert.equal(profile.matches[0].won, true);
  assert.equal(profile.matches[1].status, "voided");
  assert.equal(profile.matches[1].won, null);
  assert.equal(profile.matches[0].players.length, 2);
  assert.deepEqual(profile.matchPagination, {
    offset: 0,
    limit: 50,
    total: 2,
    hasMore: false,
    nextOffset: null,
  });

  for (const badId of [players.banned.id, 99999]) {
    const missing = await get(
      profileHandler,
      db,
      `http://localhost/api/players/${badId}/profile`,
      { id: String(badId) },
      players.a,
    );
    assert.equal(missing.status, 404);
  }
  const garbage = await get(
    profileHandler,
    db,
    "http://localhost/api/players/abc/profile",
    { id: "abc" },
    players.a,
  );
  assert.equal(garbage.status, 404);
});

test("public profile: match history pagination returns offset pages and validates offset", async () => {
  const db = createTestDb();
  const players = seedUsers(db);
  const matchIds: number[] = [];
  for (let index = 0; index < 55; index += 1) {
    matchIds.push(
      seedMatch(db, players, {
        status: "completed",
        winnerTeam: 1,
        submittedAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
      }),
    );
  }
  seedMatch(db, players, {
    status: "started",
    winnerTeam: null,
    submittedAt: null,
  });

  const baseUrl = `http://localhost/api/players/${players.a.id}/profile`;
  const params = { id: String(players.a.id) };
  const firstResponse = await get(profileHandler, db, baseUrl, params, players.a);
  assert.equal(firstResponse.status, 200);
  const first = ((await firstResponse.json()) as { profile: ProfileBody }).profile;
  assert.equal(first.matches.length, 50);
  assert.equal(first.matches[0].match_id, matchIds[54]);
  assert.equal(first.matches[49].match_id, matchIds[5]);
  assert.deepEqual(first.matchPagination, {
    offset: 0,
    limit: 50,
    total: 55,
    hasMore: true,
    nextOffset: 50,
  });

  const secondResponse = await get(
    profileHandler,
    db,
    `${baseUrl}?offset=50`,
    params,
    players.a,
  );
  assert.equal(secondResponse.status, 200);
  const second = ((await secondResponse.json()) as { profile: ProfileBody }).profile;
  assert.deepEqual(
    second.matches.map((match) => match.match_id),
    matchIds.slice(0, 5).reverse(),
  );
  assert.deepEqual(second.matchPagination, {
    offset: 50,
    limit: 50,
    total: 55,
    hasMore: false,
    nextOffset: null,
  });

  const pastEndResponse = await get(
    profileHandler,
    db,
    `${baseUrl}?offset=55`,
    params,
    players.a,
  );
  assert.equal(pastEndResponse.status, 200);
  const pastEnd = ((await pastEndResponse.json()) as { profile: ProfileBody }).profile;
  assert.deepEqual(pastEnd.matches, []);
  assert.deepEqual(pastEnd.matchPagination, {
    offset: 55,
    limit: 50,
    total: 55,
    hasMore: false,
    nextOffset: null,
  });

  for (const invalid of ["-1", "abc", "", "1.5", "99999999999999999999"]) {
    const response = await get(
      profileHandler,
      db,
      `${baseUrl}?offset=${invalid}`,
      params,
      players.a,
    );
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      error: "validation_error",
      message: "offset must be a non-negative integer.",
    });
  }
});

test("recent results: completed+voided newest first, limit validated", async () => {
  const db = createTestDb();
  const players = seedUsers(db);
  const first = seedMatch(db, players, {
    status: "completed",
    winnerTeam: 1,
    submittedAt: "2026-12-01T00:00:00.000Z",
  });
  const second = seedMatch(db, players, {
    status: "voided",
    winnerTeam: 2,
    submittedAt: "2026-12-05T00:00:00.000Z",
    voidReason: "fraud",
  });
  seedMatch(db, players, {
    status: "started",
    winnerTeam: null,
    submittedAt: null,
  });

  const response = await get(recentHandler, db, "http://localhost/api/results/recent", {}, players.a);
  assert.equal(response.status, 200);
  const body = (await response.json()) as {
    results: { match_id: number; status: string; players: unknown[] }[];
  };
  assert.deepEqual(
    body.results.map((r) => r.match_id),
    [second, first],
  );
  assert.equal(body.results[0].status, "voided");
  assert.equal(body.results[0].players.length, 2);

  const limited = await get(
    recentHandler,
    db,
    "http://localhost/api/results/recent?limit=1",
    {},
    players.a,
  );
  const limitedBody = (await limited.json()) as { results: unknown[] };
  assert.equal(limitedBody.results.length, 1);
  assert.equal(
    (await get(recentHandler, db, "http://localhost/api/results/recent?limit=0", {}, players.a)).status,
    400,
  );
});

test("seasons list returns rows newest-first and empty when none exist", async () => {
  const db = createTestDb();
  const viewer = db.seedUser({
    studentId: "202600000101",
    name: "Viewer",
    gender: "male",
  });
  const empty = await get(seasonsHandler, db, "http://localhost/api/seasons", {}, viewer);
  assert.equal(empty.status, 200);
  assert.deepEqual(await empty.json(), { seasons: [] });

  seedSeason(db, "2026-09-01", "2027-02-28", "2026–2027 Fall", 1);
  seedSeason(db, "2027-03-01", "2027-08-31", "2027 Spring", 0);
  const response = await get(seasonsHandler, db, "http://localhost/api/seasons", {}, viewer);
  const body = (await response.json()) as {
    seasons: { label: string; is_current: number }[];
  };
  assert.deepEqual(
    body.seasons.map((s) => s.label),
    ["2027 Spring", "2026–2027 Fall"],
  );
  assert.equal(body.seasons[1].is_current, 1);
});
