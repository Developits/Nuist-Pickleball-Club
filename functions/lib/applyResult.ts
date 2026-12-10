import {
  CATEGORY_FORMAT,
  isCategory,
  type Category,
} from "../../src/lib/category.ts";
import {
  computeRatingUpdates,
  RATING_BASELINE,
  type RatingUpdate,
} from "../../src/lib/rating.ts";
import { resolveCurrentSeason, type SeasonRow } from "./seasons.ts";

export interface ApplyMatchResultPlayer {
  userId: number;
}

export interface ApplyMatchResultInput {
  /** Stable caller-owned idempotency key (future: everyday Match id). */
  matchKey: string;
  category: Category;
  team1: ApplyMatchResultPlayer[];
  team2: ApplyMatchResultPlayer[];
  winner: 1 | 2;
  /** Season resolution instant; defaults to now. */
  now?: Date;
}

export interface ApplyMatchResultOutcome {
  alreadyApplied: boolean;
  season: SeasonRow;
  category: Category;
  updates: RatingUpdate[];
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

interface ValidatedInput {
  matchKey: string;
  category: Category;
  team1Ids: number[];
  team2Ids: number[];
  winner: 1 | 2;
  now?: Date;
}

function validateInput(input: ApplyMatchResultInput): ValidatedInput {
  if (typeof input !== "object" || input === null) {
    throw new Error("Match result input is required.");
  }
  const { matchKey, category, team1, team2, winner, now } = input;

  if (typeof matchKey !== "string" || matchKey.trim().length === 0 || matchKey.trim().length > 200) {
    throw new Error("matchKey must be a non-empty string up to 200 characters.");
  }
  if (!isCategory(category)) {
    throw new Error("Unknown category.");
  }
  if (winner !== 1 && winner !== 2) {
    throw new Error("Winner must be team 1 or team 2.");
  }

  const expectedSize = CATEGORY_FORMAT[category] === "singles" ? 1 : 2;
  const readIds = (team: ApplyMatchResultPlayer[]): number[] => {
    if (!Array.isArray(team) || team.length !== expectedSize) {
      throw new Error(
        `${category} requires exactly ${expectedSize} player(s) per team.`,
      );
    }
    return team.map((player) => {
      if (
        typeof player !== "object" ||
        player === null ||
        !Number.isInteger(player.userId) ||
        player.userId <= 0
      ) {
        throw new Error("Player userId must be a positive integer.");
      }
      return player.userId;
    });
  };

  const team1Ids = readIds(team1);
  const team2Ids = readIds(team2);
  const allIds = [...team1Ids, ...team2Ids];
  if (new Set(allIds).size !== allIds.length) {
    throw new Error("Players in a match must be distinct.");
  }

  return { matchKey: matchKey.trim(), category, team1Ids, team2Ids, winner, now };
}

async function existingAdjustments(
  env: { DB: D1Database },
  matchKey: string,
): Promise<AdjustmentRow[]> {
  const result = await env.DB.prepare(
    "SELECT match_key, season_id, category, user_id, team, rating_before, rating_after, delta, expected_score " +
      "FROM rating_adjustments WHERE match_key = ? ORDER BY team ASC, user_id ASC",
  )
    .bind(matchKey)
    .all<AdjustmentRow>();
  return result.results;
}

async function outcomeFromExisting(
  env: { DB: D1Database },
  rows: AdjustmentRow[],
): Promise<ApplyMatchResultOutcome> {
  const season = await env.DB.prepare(
    "SELECT id, label, starts_on, ends_on, is_current, created_at FROM seasons WHERE id = ?",
  )
    .bind(rows[0].season_id)
    .first<SeasonRow>();
  if (!season) {
    throw new Error("Season for an existing adjustment was not found.");
  }
  return {
    alreadyApplied: true,
    season,
    category: rows[0].category as Category,
    updates: rows.map((row) => ({
      userId: row.user_id,
      before: row.rating_before,
      after: row.rating_after,
      delta: row.delta,
    })),
  };
}

async function assertUsersExist(
  env: { DB: D1Database },
  userIds: number[],
): Promise<void> {
  const placeholders = userIds.map(() => "?").join(", ");
  const result = await env.DB.prepare(
    `SELECT id FROM users WHERE id IN (${placeholders})`,
  )
    .bind(...userIds)
    .all<{ id: number }>();
  const found = new Set(result.results.map((row) => row.id));
  if (userIds.some((id) => !found.has(id))) {
    throw new Error("Unknown player userId in match result.");
  }
}

async function loadRatings(
  env: { DB: D1Database },
  seasonId: number,
  category: Category,
  userIds: number[],
): Promise<Map<number, number>> {
  const placeholders = userIds.map(() => "?").join(", ");
  const result = await env.DB.prepare(
    `SELECT user_id, rating FROM ratings WHERE season_id = ? AND category = ? AND user_id IN (${placeholders})`,
  )
    .bind(seasonId, category, ...userIds)
    .all<{ user_id: number; rating: number }>();
  return new Map(result.results.map((row) => [row.user_id, row.rating]));
}

/**
 * Apply one submitted match result exactly once.
 *
 * Order: validate → duplicate check (by matchKey) → players exist →
 * resolve current season (T-201; may lazily init or roll over+archive) →
 * load ratings (baseline for first-time players) → pure engine (T-203) →
 * ONE D1 batch upserting ratings/stats and inserting immutable
 * adjustments. A batch UNIQUE failure means a concurrent submission won
 * the race: re-read and report `alreadyApplied` instead of double-applying.
 */
export async function applyMatchResult(
  env: { DB: D1Database },
  input: ApplyMatchResultInput,
): Promise<ApplyMatchResultOutcome> {
  const { matchKey, category, team1Ids, team2Ids, winner, now } =
    validateInput(input);

  const existing = await existingAdjustments(env, matchKey);
  if (existing.length > 0) {
    return outcomeFromExisting(env, existing);
  }

  const allIds = [...team1Ids, ...team2Ids];
  await assertUsersExist(env, allIds);

  const { season } = await resolveCurrentSeason(env, now);
  const ratingsByUser = await loadRatings(env, season.id, category, allIds);
  const withRating = (userId: number) => ({
    userId,
    rating: ratingsByUser.get(userId) ?? RATING_BASELINE,
  });

  const computed = computeRatingUpdates({
    category,
    team1: team1Ids.map(withRating),
    team2: team2Ids.map(withRating),
    winner,
  });

  const teamOf = new Map<number, 1 | 2>([
    ...team1Ids.map((id) => [id, 1] as const),
    ...team2Ids.map((id) => [id, 2] as const),
  ]);

  const statements: D1PreparedStatement[] = [];
  for (const update of computed.updates) {
    const team = teamOf.get(update.userId)!;
    const wins = team === winner ? 1 : 0;
    statements.push(
      env.DB.prepare(
        "INSERT INTO ratings (user_id, season_id, category, rating, matches, wins, losses) VALUES (?, ?, ?, ?, 1, ?, ?) " +
          "ON CONFLICT(user_id, season_id, category) DO UPDATE SET rating = excluded.rating, " +
          "matches = ratings.matches + 1, wins = ratings.wins + excluded.wins, losses = ratings.losses + excluded.losses, " +
          "updated_at = datetime('now')",
      ).bind(update.userId, season.id, category, update.after, wins, 1 - wins),
      env.DB.prepare(
        "INSERT INTO rating_adjustments (match_key, season_id, category, user_id, team, rating_before, rating_after, delta, expected_score) " +
          "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      ).bind(
        matchKey,
        season.id,
        category,
        update.userId,
        team,
        update.before,
        update.after,
        update.delta,
        team === 1 ? computed.expectedTeam1 : computed.expectedTeam2,
      ),
    );
  }

  try {
    await env.DB.batch(statements);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("UNIQUE")) {
      const raced = await existingAdjustments(env, matchKey);
      if (raced.length > 0) {
        return outcomeFromExisting(env, raced);
      }
    }
    throw error;
  }

  return {
    alreadyApplied: false,
    season,
    category,
    updates: computed.updates,
  };
}
