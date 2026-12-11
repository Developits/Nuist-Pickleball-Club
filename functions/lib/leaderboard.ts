import {
  isCategory,
  type Category,
} from "../../src/lib/category.ts";
import {
  rankingTier,
  sortLeaderboardEntries,
  winRate,
  type RankingTier,
} from "../../src/lib/rating.ts";
import { seasonPeriodForInstant } from "../../src/lib/season.ts";
import {
  requireAuthenticatedUser,
  type AuthGuardEnv,
} from "./authGuard.ts";
import { getSeasonById, getSeasonByStart, type SeasonRow } from "./seasons.ts";

export interface LeaderboardSeasonRef {
  id: number | null;
  label: string;
  starts_on: string;
  ends_on: string;
}

export interface LeaderboardRow {
  user_id: number;
  student_id: string;
  name: string;
  gender: string;
  rating: number;
  matches: number;
  wins: number;
  losses: number;
  win_rate: number;
  tier: RankingTier;
  rank: number | null;
}

export interface LeaderboardData {
  season: LeaderboardSeasonRef;
  category: Category;
  ranked: LeaderboardRow[];
  provisional: LeaderboardRow[];
}

interface RatingJoinRow {
  user_id: number;
  student_id: string;
  name: string;
  gender: string;
  rating: number;
  matches: number;
  wins: number;
  losses: number;
}

function seasonRef(row: SeasonRow): LeaderboardSeasonRef {
  return {
    id: row.id,
    label: row.label,
    starts_on: row.starts_on,
    ends_on: row.ends_on,
  };
}

/**
 * Resolve which season a read-only leaderboard request targets WITHOUT
 * writing: an explicit seasonId wins; otherwise the calendar period for
 * `now` (its DB row if one exists, else a null-id ref with empty rows).
 */
export async function resolveLeaderboardSeason(
  env: { DB: D1Database },
  seasonId: number | null,
  now: Date,
): Promise<LeaderboardSeasonRef | null> {
  if (seasonId !== null) {
    const row = await getSeasonById(env, seasonId);
    return row ? seasonRef(row) : null;
  }
  const period = seasonPeriodForInstant(now);
  const row = await getSeasonByStart(env, period.startsOn);
  return row
    ? seasonRef(row)
    : {
        id: null,
        label: period.label,
        starts_on: period.startsOn,
        ends_on: period.endsOn,
      };
}

export async function getLeaderboardData(
  env: { DB: D1Database },
  category: Category,
  seasonId: number | null,
  now: Date = new Date(),
): Promise<LeaderboardData | null> {
  const season = await resolveLeaderboardSeason(env, seasonId, now);
  if (!season) {
    return null;
  }
  if (season.id === null) {
    return { season, category, ranked: [], provisional: [] };
  }

  const rows = (
    await env.DB.prepare(
      "SELECT r.user_id, r.rating, r.matches, r.wins, r.losses, u.student_id, u.name, u.gender " +
        "FROM ratings r JOIN users u ON u.id = r.user_id " +
        "WHERE r.season_id = ? AND r.category = ? AND u.status = 'active'",
    )
      .bind(season.id, category)
      .all<RatingJoinRow>()
  ).results;

  const sorted = sortLeaderboardEntries(
    rows.map((r) => ({ userId: r.user_id, rating: r.rating, matches: r.matches })),
  );
  const byUserId = new Map(rows.map((r) => [r.user_id, r]));

  const ranked: LeaderboardRow[] = [];
  const provisional: LeaderboardRow[] = [];
  for (const entry of sorted) {
    const row = byUserId.get(entry.userId)!;
    const tier = rankingTier(row.matches);
    const out: LeaderboardRow = {
      user_id: row.user_id,
      student_id: row.student_id,
      name: row.name,
      gender: row.gender,
      rating: row.rating,
      matches: row.matches,
      wins: row.wins,
      losses: row.losses,
      win_rate: winRate(row.wins, row.matches),
      tier,
      rank: tier === "ranked" ? ranked.length + 1 : null,
    };
    if (tier === "ranked") {
      ranked.push(out);
    } else {
      provisional.push(out);
    }
  }

  return { season, category, ranked, provisional };
}

function jsonError(status: number, error: string, message: string): Response {
  return Response.json(
    { error, message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export const onRequestLeaderboard: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const params = new URL(request.url).searchParams;

  const categoryRaw = params.get("category") ?? "mens_singles";
  if (!isCategory(categoryRaw)) {
    return jsonError(
      400,
      "validation_error",
      "category must be one of mens_singles, womens_singles, mens_doubles, womens_doubles, mixed_doubles.",
    );
  }

  const seasonIdRaw = params.get("seasonId");
  let seasonId: number | null = null;
  if (seasonIdRaw !== null) {
    if (!/^\d+$/.test(seasonIdRaw) || Number(seasonIdRaw) <= 0) {
      return jsonError(400, "validation_error", "seasonId must be a positive integer.");
    }
    seasonId = Number(seasonIdRaw);
  }

  const data = await getLeaderboardData(env, categoryRaw, seasonId);
  if (!data) {
    return jsonError(404, "not_found", "Season not found.");
  }
  return Response.json(data, {
    headers: { "Cache-Control": "no-store" },
  });
};
