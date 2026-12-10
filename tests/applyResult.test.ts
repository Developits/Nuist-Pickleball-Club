import assert from "node:assert/strict";
import test from "node:test";
import { applyMatchResult } from "../functions/lib/applyResult.ts";
import type { SeasonRow } from "../functions/lib/seasons.ts";
import { expectedScore } from "../src/lib/rating.ts";

interface RatingRow {
  user_id: number;
  season_id: number;
  category: string;
  rating: number;
  matches: number;
  wins: number;
  losses: number;
}

interface AdjustmentRow {
  match_key: string;
  season_id: number;
  category: string;
  user_id: number;
  team: number;
  rating_before: number;
  rating_after: number;
  delta: number;
  expected_score: number;
}

const FALL_2026: SeasonRow = {
  id: 1,
  label: "2026\u20132027 Fall",
  starts_on: "2026-09-01",
  ends_on: "2027-02-28",
  is_current: 1,
  created_at: "2026-09-01 00:00:00",
};

const SPRING_2027: SeasonRow = {
  id: 9,
  label: "2027 Spring",
  starts_on: "2027-03-01",
  ends_on: "2027-08-31",
  is_current: 1,
  created_at: "2027-03-01 00:00:00",
};

function fakeDb(
  options: {
    userIds?: number[];
    seasons?: SeasonRow[];
    ratings?: RatingRow[];
    concurrentWinner?: AdjustmentRow[];
  } = {},
) {
  const users = new Set(options.userIds ?? [101, 102, 103, 104, 105]);
  const seasonsByStart = new Map<string, SeasonRow>();
  for (const season of options.seasons ?? []) {
    seasonsByStart.set(season.starts_on, { ...season });
  }
  let nextSeasonId =
    Math.max(0, ...[...seasonsByStart.values()].map((s) => s.id)) + 1;

  const ratingKey = (userId: number, seasonId: number, category: string) =>
    `${userId}|${seasonId}|${category}`;
  const ratings = new Map<string, RatingRow>();
  for (const row of options.ratings ?? []) {
    ratings.set(ratingKey(row.user_id, row.season_id, row.category), { ...row });
  }
  const adjustments: AdjustmentRow[] = [];
  const archive: RatingRow[] = [];
  const batches: { sql: string; params: unknown[] }[][] = [];
  let winnerInjected = false;

  interface Statement {
    sql: string;
    params: unknown[];
    bind: (...params: unknown[]) => Statement;
    first: () => Promise<unknown>;
    all: () => Promise<{ results: unknown[] }>;
    run: () => Promise<{ meta: { changes: number } }>;
  }

  const findCurrent = () =>
    [...seasonsByStart.values()].find((s) => s.is_current === 1) ?? null;

  const DB = {
    prepare(sql: string): Statement {
      const statement: Statement = {
        sql,
        params: [],
        bind(...params: unknown[]) {
          statement.params = params;
          return statement;
        },
        async first() {
          if (sql.includes("WHERE starts_on = ?")) {
            return seasonsByStart.get(String(statement.params[0])) ?? null;
          }
          if (sql.includes("is_current = 1")) {
            return findCurrent();
          }
          if (sql.includes("FROM seasons") && sql.includes("WHERE id = ?")) {
            return (
              [...seasonsByStart.values()].find(
                (s) => s.id === statement.params[0],
              ) ?? null
            );
          }
          return null;
        },
        async all() {
          if (sql.includes("FROM rating_adjustments")) {
            const matchKey = statement.params[0];
            return {
              results: adjustments
                .filter((a) => a.match_key === matchKey)
                .sort((a, b) => a.team - b.team || a.user_id - b.user_id),
            };
          }
          if (sql.includes("FROM users")) {
            return {
              results: (statement.params as number[])
                .filter((id) => users.has(id))
                .map((id) => ({ id })),
            };
          }
          if (sql.includes("FROM ratings")) {
            const [seasonId, category, ...ids] = statement.params as [
              number,
              string,
              ...number[],
            ];
            return {
              results: [...ratings.values()]
                .filter(
                  (r) =>
                    r.season_id === seasonId &&
                    r.category === category &&
                    ids.includes(r.user_id),
                )
                .map((r) => ({ user_id: r.user_id, rating: r.rating })),
            };
          }
          return { results: [] };
        },
        async run() {
          return { meta: { changes: 1 } };
        },
      };
      return statement;
    },

    async batch(statements: Statement[]) {
      batches.push(statements.map((s) => ({ sql: s.sql, params: s.params })));

      // Simulate a concurrent winner committing first (race test hook).
      if (
        options.concurrentWinner &&
        !winnerInjected &&
        statements.some((s) => s.sql.includes("rating_adjustments"))
      ) {
        winnerInjected = true;
        adjustments.push(...options.concurrentWinner);
      }

      // Atomic uniqueness pre-check for adjustment inserts.
      const seen = new Set(
        adjustments.map((a) => `${a.match_key}|${a.user_id}`),
      );
      for (const s of statements) {
        if (s.sql.includes("INSERT INTO rating_adjustments")) {
          const key = `${s.params[0]}|${s.params[3]}`;
          if (seen.has(key)) {
            throw new Error(
              "UNIQUE constraint failed: rating_adjustments.match_key, rating_adjustments.user_id",
            );
          }
          seen.add(key);
        }
      }

      const metas: { meta: { changes: number } }[] = [];
      for (const s of statements) {
        const sql = s.sql;
        if (sql.includes("UPDATE seasons SET is_current = 0")) {
          const row = [...seasonsByStart.values()].find(
            (r) => r.id === s.params[0],
          );
          if (row) row.is_current = 0;
          metas.push({ meta: { changes: 1 } });
        } else if (sql.includes("UPDATE seasons SET is_current = 1")) {
          const row = [...seasonsByStart.values()].find(
            (r) => r.id === s.params[0],
          );
          if (row) row.is_current = 1;
          metas.push({ meta: { changes: 1 } });
        } else if (sql.includes("INSERT INTO seasons")) {
          const row: SeasonRow = {
            id: nextSeasonId++,
            label: String(s.params[0]),
            starts_on: String(s.params[1]),
            ends_on: String(s.params[2]),
            is_current: 1,
            created_at: "2026-01-01 00:00:00",
          };
          seasonsByStart.set(row.starts_on, row);
          metas.push({ meta: { changes: 1 } });
        } else if (sql.includes("INSERT INTO season_archive")) {
          const seasonId = s.params[0] as number;
          let copied = 0;
          for (const r of ratings.values()) {
            if (
              r.season_id === seasonId &&
              !archive.some(
                (a) =>
                  a.user_id === r.user_id &&
                  a.season_id === r.season_id &&
                  a.category === r.category,
              )
            ) {
              archive.push({ ...r });
              copied += 1;
            }
          }
          metas.push({ meta: { changes: copied } });
        } else if (sql.includes("INSERT INTO ratings")) {
          const [userId, seasonId, category, rating, wins, losses] = s.params as [
            number,
            number,
            string,
            number,
            number,
            number,
          ];
          const key = ratingKey(userId, seasonId, category);
          const existing = ratings.get(key);
          if (existing) {
            existing.rating = rating;
            existing.matches += 1;
            existing.wins += wins;
            existing.losses += losses;
          } else {
            ratings.set(key, {
              user_id: userId,
              season_id: seasonId,
              category,
              rating,
              matches: 1,
              wins,
              losses,
            });
          }
          metas.push({ meta: { changes: 1 } });
        } else if (sql.includes("INSERT INTO rating_adjustments")) {
          const [match_key, season_id, category, user_id, team, rating_before, rating_after, delta, expected_score] =
            s.params as [string, number, string, number, number, number, number, number, number];
          adjustments.push({
            match_key,
            season_id,
            category,
            user_id,
            team,
            rating_before,
            rating_after,
            delta,
            expected_score,
          });
          metas.push({ meta: { changes: 1 } });
        } else {
          metas.push({ meta: { changes: 1 } });
        }
      }
      return metas;
    },
  };

  return {
    DB,
    batches,
    adjustments,
    archive,
    getRating(userId: number, seasonId: number, category: string) {
      return ratings.get(ratingKey(userId, seasonId, category)) ?? null;
    },
  };
}

const DEC_2026 = new Date("2026-12-11T15:00:00Z");
const MAR_2027 = new Date("2027-03-05T12:00:00Z");

function singlesInput(overrides: object = {}) {
  return {
    matchKey: "match-1",
    category: "mens_singles" as const,
    team1: [{ userId: 101 }],
    team2: [{ userId: 102 }],
    winner: 1 as const,
    now: DEC_2026,
    ...overrides,
  };
}

test("first application: baseline ratings created, stats and adjustments written", async () => {
  const db = fakeDb();
  const outcome = await applyMatchResult({ DB: db.DB }, singlesInput());

  assert.equal(outcome.alreadyApplied, false);
  assert.equal(outcome.season.starts_on, "2026-09-01");
  assert.deepEqual(outcome.updates, [
    { userId: 101, before: 1500, after: 1516, delta: 16 },
    { userId: 102, before: 1500, after: 1484, delta: -16 },
  ]);

  const winner = db.getRating(101, outcome.season.id, "mens_singles");
  assert.equal(winner?.rating, 1516);
  assert.deepEqual([winner?.matches, winner?.wins, winner?.losses], [1, 1, 0]);
  const loser = db.getRating(102, outcome.season.id, "mens_singles");
  assert.deepEqual([loser?.matches, loser?.wins, loser?.losses], [1, 0, 1]);

  assert.equal(db.adjustments.length, 2);
  assert.equal(db.adjustments[0].expected_score, 0.5);
  assert.equal(db.adjustments[0].match_key, "match-1");
});

test("duplicate submission returns alreadyApplied and changes nothing", async () => {
  const db = fakeDb();
  const first = await applyMatchResult({ DB: db.DB }, singlesInput());
  const batchCount = db.batches.length;

  const second = await applyMatchResult({ DB: db.DB }, singlesInput());
  assert.equal(second.alreadyApplied, true);
  assert.deepEqual(second.updates, first.updates);
  assert.equal(second.season.id, first.season.id);
  assert.equal(db.batches.length, batchCount);
  assert.equal(db.adjustments.length, 2);
  assert.equal(db.getRating(101, first.season.id, "mens_singles")?.matches, 1);
});

test("a second distinct match uses updated ratings and accumulates stats", async () => {
  const db = fakeDb();
  const first = await applyMatchResult({ DB: db.DB }, singlesInput());
  const second = await applyMatchResult(
    { DB: db.DB },
    singlesInput({ matchKey: "match-2", winner: 2 as const }),
  );

  const expected1 = expectedScore(1516, 1484);
  const expectedDelta2 = 32 * (1 - (1 - expected1));
  assert.ok(Math.abs(second.updates[1].delta - expectedDelta2) < 1e-9);
  assert.equal(second.updates[1].before, 1484);

  const row101 = db.getRating(101, first.season.id, "mens_singles");
  assert.deepEqual([row101?.matches, row101?.wins, row101?.losses], [2, 1, 1]);
  assert.equal(db.adjustments.length, 4);
});

test("new player joins at baseline while an existing player keeps their rating", async () => {
  const db = fakeDb();
  await applyMatchResult({ DB: db.DB }, singlesInput());
  const outcome = await applyMatchResult(
    { DB: db.DB },
    singlesInput({ matchKey: "match-new", team2: [{ userId: 105 }] }),
  );
  assert.equal(outcome.updates[1].userId, 105);
  assert.equal(outcome.updates[1].before, 1500);
  assert.equal(outcome.updates[0].before, 1516);
});

test("ratings from a previous season do not leak into the fresh baseline", async () => {
  const oldFall: SeasonRow = { ...FALL_2026, is_current: 0 };
  const db = fakeDb({
    seasons: [oldFall, SPRING_2027],
    ratings: [
      {
        user_id: 101,
        season_id: oldFall.id,
        category: "mens_singles",
        rating: 2000,
        matches: 20,
        wins: 18,
        losses: 2,
      },
    ],
  });
  const outcome = await applyMatchResult(
    { DB: db.DB },
    singlesInput({ now: MAR_2027 }),
  );
  assert.equal(outcome.season.id, SPRING_2027.id);
  assert.equal(outcome.updates[0].before, 1500);
  const old = db.getRating(101, oldFall.id, "mens_singles");
  assert.deepEqual([old?.rating, old?.matches], [2000, 20]);
});

test("rollover archives the old season's ratings before applying in the new season", async () => {
  const db = fakeDb({
    seasons: [FALL_2026],
    ratings: [
      { user_id: 101, season_id: 1, category: "mens_singles", rating: 1600, matches: 10, wins: 7, losses: 3 },
      { user_id: 102, season_id: 1, category: "mens_singles", rating: 1400, matches: 10, wins: 3, losses: 7 },
    ],
  });
  const outcome = await applyMatchResult(
    { DB: db.DB },
    singlesInput({ now: MAR_2027 }),
  );

  assert.notEqual(outcome.season.starts_on, "2026-09-01");
  // Archive snapshots hold the pre-match fall ratings.
  assert.equal(db.archive.length, 2);
  assert.equal(
    db.archive.find((a) => a.user_id === 101)?.rating,
    1600,
  );
  // The match itself applied from fresh spring baselines.
  assert.equal(outcome.updates[0].before, 1500);
  assert.equal(db.adjustments[0].season_id, outcome.season.id);
});

test("unknown player throws and writes no ratings or adjustments", async () => {
  const db = fakeDb({ seasons: [FALL_2026] });
  await assert.rejects(
    () =>
      applyMatchResult(
        { DB: db.DB },
        singlesInput({ team2: [{ userId: 999 }] }),
      ),
    /Unknown player/,
  );
  assert.equal(db.adjustments.length, 0);
  assert.equal(db.batches.length, 0);
});

test("invalid inputs throw before any DB writes", async () => {
  const db = fakeDb({ seasons: [FALL_2026] });
  const env = { DB: db.DB };
  await assert.rejects(
    () => applyMatchResult(env, singlesInput({ matchKey: "  " })),
    /matchKey/,
  );
  await assert.rejects(
    () =>
      applyMatchResult(
        env,
        singlesInput({ team2: [{ userId: 101 }] }),
      ),
    /distinct/,
  );
  await assert.rejects(
    () =>
      applyMatchResult(
        env,
        singlesInput({ category: "mixed_doubles" as const }),
      ),
    /exactly 2/,
  );
  assert.equal(db.batches.length, 0);
  assert.equal(db.adjustments.length, 0);
});

test("concurrent duplicate submission loses the race exactly once", async () => {
  const winnerAdjustments: AdjustmentRow[] = [
    {
      match_key: "match-1",
      season_id: FALL_2026.id,
      category: "mens_singles",
      user_id: 101,
      team: 1,
      rating_before: 1500,
      rating_after: 1516,
      delta: 16,
      expected_score: 0.5,
    },
    {
      match_key: "match-1",
      season_id: FALL_2026.id,
      category: "mens_singles",
      user_id: 102,
      team: 2,
      rating_before: 1500,
      rating_after: 1484,
      delta: -16,
      expected_score: 0.5,
    },
  ];
  const db = fakeDb({
    seasons: [FALL_2026],
    // The concurrent winner already applied: ratings are at post-match values.
    ratings: [
      { user_id: 101, season_id: 1, category: "mens_singles", rating: 1516, matches: 1, wins: 1, losses: 0 },
      { user_id: 102, season_id: 1, category: "mens_singles", rating: 1484, matches: 1, wins: 0, losses: 1 },
    ],
    concurrentWinner: winnerAdjustments,
  });

  const outcome = await applyMatchResult({ DB: db.DB }, singlesInput());
  assert.equal(outcome.alreadyApplied, true);
  assert.deepEqual(outcome.updates, [
    { userId: 101, before: 1500, after: 1516, delta: 16 },
    { userId: 102, before: 1500, after: 1484, delta: -16 },
  ]);
  // Loser's batch rolled back: still the winner's single application.
  assert.equal(db.adjustments.length, 2);
  assert.equal(db.getRating(101, 1, "mens_singles")?.matches, 1);
  assert.equal(db.getRating(102, 1, "mens_singles")?.matches, 1);
});
