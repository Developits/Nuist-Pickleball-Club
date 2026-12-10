import {
  CATEGORY_FORMAT,
  isCategory,
  type Category,
} from "./category.ts";

/**
 * Elo-style rating engine (PRD §5, ARCHITECTURE.md §4.1).
 *
 * Numbers approved by the owner 2026-12-11 (T-203): fixed K=32, no margin
 * effect (win/loss only), doubles use pair-average expectation with the
 * same team delta applied individually. Baseline is 1500 — the owner left
 * that question unanswered, so it stays the long-standing schema default
 * behind this single constant until explicitly confirmed or changed.
 *
 * E(a,b) = 1 / (1 + 10^(-(a-b)/400)); delta = K * (score - E).
 * Ratings are stored fractional (REAL); display rounding is a UI concern.
 */
export const RATING_BASELINE = 1500;
export const RATING_K = 32;

/** Matches in a category/season needed to be officially ranked (PRD §5). */
export const PROVISIONAL_MATCH_THRESHOLD = 5;

export interface RatingPlayerInput {
  userId: number;
  rating: number;
}

export interface RatingMatchInput {
  category: Category;
  team1: RatingPlayerInput[];
  team2: RatingPlayerInput[];
  winner: 1 | 2;
}

export interface RatingUpdate {
  userId: number;
  before: number;
  after: number;
  delta: number;
}

export interface RatingMatchResult {
  category: Category;
  expectedTeam1: number;
  expectedTeam2: number;
  deltaTeam1: number;
  deltaTeam2: number;
  updates: RatingUpdate[];
}

export function expectedScore(ratingA: number, ratingB: number): number {
  if (!Number.isFinite(ratingA) || !Number.isFinite(ratingB)) {
    throw new Error("Ratings must be finite numbers.");
  }
  return 1 / (1 + 10 ** (-(ratingA - ratingB) / 400));
}

function teamAverage(players: RatingPlayerInput[]): number {
  const sum = players.reduce((total, player) => total + player.rating, 0);
  return sum / players.length;
}

function validatePlayers(
  category: Category,
  team: RatingPlayerInput[],
  seen: Set<number>,
): void {
  const expectedSize = CATEGORY_FORMAT[category] === "singles" ? 1 : 2;
  if (!Array.isArray(team) || team.length !== expectedSize) {
    throw new Error(
      `${category} requires exactly ${expectedSize} player(s) per team.`,
    );
  }
  for (const player of team) {
    if (
      typeof player !== "object" ||
      player === null ||
      !Number.isInteger(player.userId) ||
      player.userId <= 0
    ) {
      throw new Error("Player userId must be a positive integer.");
    }
    if (!Number.isFinite(player.rating)) {
      throw new Error("Player ratings must be finite numbers.");
    }
    if (seen.has(player.userId)) {
      throw new Error("Players in a match must be distinct.");
    }
    seen.add(player.userId);
  }
}

export function computeRatingUpdates(
  input: RatingMatchInput,
): RatingMatchResult {
  const { category, team1, team2, winner } = input;

  if (!isCategory(category)) {
    throw new Error("Unknown category.");
  }
  if (winner !== 1 && winner !== 2) {
    throw new Error("Winner must be team 1 or team 2.");
  }

  const seen = new Set<number>();
  validatePlayers(category, team1, seen);
  validatePlayers(category, team2, seen);

  const expectedTeam1 = expectedScore(teamAverage(team1), teamAverage(team2));
  const expectedTeam2 = 1 - expectedTeam1;
  const deltaTeam1 = RATING_K * ((winner === 1 ? 1 : 0) - expectedTeam1);
  const deltaTeam2 = RATING_K * ((winner === 2 ? 1 : 0) - expectedTeam2);

  const updates: RatingUpdate[] = [
    ...team1.map((player) => ({
      userId: player.userId,
      before: player.rating,
      after: player.rating + deltaTeam1,
      delta: deltaTeam1,
    })),
    ...team2.map((player) => ({
      userId: player.userId,
      before: player.rating,
      after: player.rating + deltaTeam2,
      delta: deltaTeam2,
    })),
  ];

  return {
    category,
    expectedTeam1,
    expectedTeam2,
    deltaTeam1,
    deltaTeam2,
    updates,
  };
}

// ---------------------------------------------------------------------------
// Provisional ranking (PRD §5): fewer than 5 matches in the category this
// season means unranked/provisional, listed below ranked players regardless
// of rating value.
// ---------------------------------------------------------------------------

export type RankingTier = "ranked" | "provisional";

export function rankingTier(matches: number): RankingTier {
  if (!Number.isInteger(matches) || matches < 0) {
    throw new Error("matches must be a non-negative integer.");
  }
  return matches >= PROVISIONAL_MATCH_THRESHOLD ? "ranked" : "provisional";
}

export function isProvisional(matches: number): boolean {
  return rankingTier(matches) === "provisional";
}

export interface LeaderboardEntryInput {
  userId: number;
  rating: number;
  matches: number;
}

/**
 * Leaderboard ordering: ranked tier before provisional; within a tier by
 * rating descending, then matches descending (more proven first), then
 * userId ascending so ordering is fully deterministic.
 */
export function compareLeaderboardEntries(
  a: LeaderboardEntryInput,
  b: LeaderboardEntryInput,
): number {
  if (!Number.isFinite(a.rating) || !Number.isFinite(b.rating)) {
    throw new Error("Ratings must be finite numbers.");
  }
  const tierA = rankingTier(a.matches);
  const tierB = rankingTier(b.matches);
  if (tierA !== tierB) {
    return tierA === "ranked" ? -1 : 1;
  }
  if (a.rating !== b.rating) {
    return b.rating - a.rating;
  }
  if (a.matches !== b.matches) {
    return b.matches - a.matches;
  }
  return a.userId - b.userId;
}

export function sortLeaderboardEntries(
  entries: LeaderboardEntryInput[],
): LeaderboardEntryInput[] {
  return [...entries].sort(compareLeaderboardEntries);
}

/** Wins as a fraction of matches played (0 when no matches yet). */
export function winRate(wins: number, matches: number): number {
  if (!Number.isInteger(wins) || wins < 0) {
    throw new Error("wins must be a non-negative integer.");
  }
  if (!Number.isInteger(matches) || matches < 0) {
    throw new Error("matches must be a non-negative integer.");
  }
  if (wins > matches) {
    throw new Error("wins cannot exceed matches.");
  }
  return matches === 0 ? 0 : wins / matches;
}
