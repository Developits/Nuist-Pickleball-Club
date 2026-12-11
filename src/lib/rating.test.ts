import assert from "node:assert/strict";
import test from "node:test";
import {
  PROVISIONAL_MATCH_THRESHOLD,
  RATING_BASELINE,
  RATING_K,
  compareLeaderboardEntries,
  computeRatingUpdates,
  expectedScore,
  isProvisional,
  rankingTier,
  sortLeaderboardEntries,
  winRate,
  type RatingMatchInput,
} from "./rating.ts";

function close(actual: number, expected: number): void {
  assert.ok(
    Math.abs(actual - expected) < 1e-9,
    `expected ${actual} to be within 1e-9 of ${expected}`,
  );
}

const UPSET_DELTA = 24.311901652734655; // 32 * (1 - E(1400,1600))
const FAVOURITE_DELTA = 7.688098347265349; // 32 * (1 - E(1600,1400))

test("approved constants: baseline 1500 (owner-confirmed), K=32 fixed", () => {
  assert.equal(RATING_BASELINE, 1500);
  assert.equal(RATING_K, 32);
});

test("expectedScore: equal ratings are 0.5 and pairs sum to 1", () => {
  assert.equal(expectedScore(1500, 1500), 0.5);
  close(expectedScore(1400, 1600), 0.2402530733520421);
  close(expectedScore(1600, 1400), 0.7597469266479578);
  close(
    expectedScore(1400, 1600) + expectedScore(1600, 1400),
    1,
  );
  assert.throws(() => expectedScore(Number.NaN, 1500), /finite/);
});

test("singles equal ratings: winner +16 to 1516, loser -16 to 1484", () => {
  const result = computeRatingUpdates({
    category: "mens_singles",
    team1: [{ userId: 1, rating: 1500 }],
    team2: [{ userId: 2, rating: 1500 }],
    winner: 1,
  });
  assert.equal(result.expectedTeam1, 0.5);
  assert.equal(result.deltaTeam1, 16);
  assert.equal(result.deltaTeam2, -16);
  assert.deepEqual(result.updates, [
    { userId: 1, before: 1500, after: 1516, delta: 16 },
    { userId: 2, before: 1500, after: 1484, delta: -16 },
  ]);
});

test("singles upset: 1400 beating 1600 gains more than a favourite win", () => {
  const upset = computeRatingUpdates({
    category: "womens_singles",
    team1: [{ userId: 1, rating: 1400 }],
    team2: [{ userId: 2, rating: 1600 }],
    winner: 1,
  });
  close(upset.deltaTeam1, UPSET_DELTA);
  close(upset.updates[0].after, 1400 + UPSET_DELTA);
  close(upset.updates[1].after, 1600 - UPSET_DELTA);

  const favourite = computeRatingUpdates({
    category: "womens_singles",
    team1: [{ userId: 1, rating: 1600 }],
    team2: [{ userId: 2, rating: 1400 }],
    winner: 1,
  });
  close(favourite.deltaTeam1, FAVOURITE_DELTA);
  assert.ok(upset.deltaTeam1 > favourite.deltaTeam1);
});

test("team 2 wins are symmetric (no margin or team bias)", () => {
  const result = computeRatingUpdates({
    category: "mens_singles",
    team1: [{ userId: 1, rating: 1500 }],
    team2: [{ userId: 2, rating: 1500 }],
    winner: 2,
  });
  assert.deepEqual(
    result.updates.map((u) => u.delta),
    [-16, 16],
  );
});

test("doubles pair-average: equal averages give every winner +16 individually", () => {
  const result = computeRatingUpdates({
    category: "mixed_doubles",
    team1: [
      { userId: 1, rating: 1600 },
      { userId: 2, rating: 1400 },
    ],
    team2: [
      { userId: 3, rating: 1500 },
      { userId: 4, rating: 1500 },
    ],
    winner: 1,
  });
  assert.equal(result.expectedTeam1, 0.5);
  assert.deepEqual(
    result.updates.map((u) => [u.userId, u.after]),
    [
      [1, 1616],
      [2, 1416],
      [3, 1484],
      [4, 1484],
    ],
  );
});

test("doubles upset: partner rated 1200 gains the same +24.31 as their 1600 partner", () => {
  const result = computeRatingUpdates({
    category: "mens_doubles",
    team1: [
      { userId: 1, rating: 1200 },
      { userId: 2, rating: 1600 },
    ],
    team2: [
      { userId: 3, rating: 1600 },
      { userId: 4, rating: 1600 },
    ],
    winner: 1,
  });
  close(result.deltaTeam1, UPSET_DELTA);
  close(result.updates[0].delta, UPSET_DELTA);
  close(result.updates[1].delta, UPSET_DELTA);
  close(result.updates[2].delta, -UPSET_DELTA);
  close(result.updates[3].delta, -UPSET_DELTA);
});

test("updates are zero-sum across the match", () => {
  const cases: RatingMatchInput[] = [
    {
      category: "mens_singles",
      team1: [{ userId: 1, rating: 1700 }],
      team2: [{ userId: 2, rating: 1300 }],
      winner: 2,
    },
    {
      category: "womens_doubles",
      team1: [
        { userId: 1, rating: 1111 },
        { userId: 2, rating: 2222 },
      ],
      team2: [
        { userId: 3, rating: 1500 },
        { userId: 4, rating: 1500 },
      ],
      winner: 1,
    },
  ];
  for (const input of cases) {
    const result = computeRatingUpdates(input);
    close(
      result.updates.reduce((sum, u) => sum + u.delta, 0),
      0,
    );
  }
});

test("invalid inputs throw instead of producing updates", () => {
  const base: RatingMatchInput = {
    category: "mens_singles",
    team1: [{ userId: 1, rating: 1500 }],
    team2: [{ userId: 2, rating: 1500 }],
    winner: 1,
  };
  assert.throws(
    () =>
      computeRatingUpdates({ ...base, category: "open" } as unknown as RatingMatchInput),
    /Unknown category/,
  );
  assert.throws(
    () =>
      computeRatingUpdates({
        ...base,
        team1: [
          { userId: 1, rating: 1500 },
          { userId: 3, rating: 1500 },
        ],
      }),
    /exactly 1 player/,
  );
  assert.throws(
    () =>
      computeRatingUpdates({
        category: "mixed_doubles",
        team1: [{ userId: 1, rating: 1500 }],
        team2: [
          { userId: 2, rating: 1500 },
          { userId: 3, rating: 1500 },
        ],
        winner: 1,
      }),
    /exactly 2 player/,
  );
  assert.throws(
    () =>
      computeRatingUpdates({ ...base, winner: 3 } as unknown as RatingMatchInput),
    /Winner must be/,
  );
  assert.throws(
    () =>
      computeRatingUpdates({
        ...base,
        team2: [{ userId: 1, rating: 1500 }],
      }),
    /distinct/,
  );
  assert.throws(
    () =>
      computeRatingUpdates({
        ...base,
        team1: [{ userId: 1, rating: Number.POSITIVE_INFINITY }],
      }),
    /finite/,
  );
  assert.throws(
    () =>
      computeRatingUpdates({
        ...base,
        team1: [{ userId: 0, rating: 1500 }],
      }),
    /positive integer/,
  );
});

test("provisional below 5 matches, ranked at exactly 5 (PRD §5)", () => {
  assert.equal(PROVISIONAL_MATCH_THRESHOLD, 5);
  assert.equal(rankingTier(0), "provisional");
  assert.equal(rankingTier(4), "provisional");
  assert.equal(rankingTier(5), "ranked");
  assert.equal(rankingTier(100), "ranked");
  assert.equal(isProvisional(4), true);
  assert.equal(isProvisional(5), false);
  assert.throws(() => rankingTier(-1), /non-negative integer/);
  assert.throws(() => rankingTier(2.5), /non-negative integer/);
  assert.throws(() => rankingTier(Number.NaN), /non-negative integer/);
});

test("leaderboard ordering: ranked tier first regardless of rating, then deterministic tie-breaks", () => {
  const entries = [
    { userId: 4, rating: 1500, matches: 0 },
    { userId: 2, rating: 1700, matches: 4 },
    { userId: 1, rating: 1600, matches: 5 },
    { userId: 5, rating: 1500, matches: 4 },
    { userId: 3, rating: 1500, matches: 20 },
  ];
  const sorted = sortLeaderboardEntries(entries);
  // Ranked: 1600 (user 1), then 1500/20 matches (user 3).
  // Provisional below all ranked, even the 1700-rated user 2;
  // within provisional: rating desc, then matches desc.
  assert.deepEqual(
    sorted.map((e) => e.userId),
    [1, 3, 2, 5, 4],
  );
  // Input array is not mutated.
  assert.deepEqual(
    entries.map((e) => e.userId),
    [4, 2, 1, 5, 3],
  );
});

test("leaderboard ties on rating+matches fall back to userId ascending", () => {
  const sorted = sortLeaderboardEntries([
    { userId: 9, rating: 1500, matches: 10 },
    { userId: 4, rating: 1500, matches: 10 },
  ]);
  assert.deepEqual(
    sorted.map((e) => e.userId),
    [4, 9],
  );
  assert.ok(
    compareLeaderboardEntries(
      { userId: 4, rating: 1500, matches: 10 },
      { userId: 9, rating: 1500, matches: 10 },
    ) < 0,
  );
  assert.throws(
    () =>
      compareLeaderboardEntries(
        { userId: 1, rating: Number.NaN, matches: 5 },
        { userId: 2, rating: 1500, matches: 5 },
      ),
    /finite/,
  );
});

test("winRate boundaries and validation", () => {
  assert.equal(winRate(0, 0), 0);
  assert.equal(winRate(3, 4), 0.75);
  assert.equal(winRate(5, 5), 1);
  assert.throws(() => winRate(6, 5), /cannot exceed/);
  assert.throws(() => winRate(-1, 5), /non-negative integer/);
  assert.throws(() => winRate(1, 2.5), /non-negative integer/);
});
