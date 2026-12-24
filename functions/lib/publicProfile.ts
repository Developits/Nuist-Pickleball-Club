import { CATEGORIES, type Category } from "../../src/lib/category.ts";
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
import {
  resolveLeaderboardSeason,
  type LeaderboardSeasonRef,
} from "./leaderboard.ts";

export interface ProfileCategory {
  category: Category;
  rating: number;
  matches: number;
  wins: number;
  losses: number;
  win_rate: number;
  tier: RankingTier;
  rank: number | null;
}

export interface ProfileMatchPlayer {
  user_id: number;
  student_id: string;
  name: string;
  team: number;
}

export interface ProfileMatch {
  match_id: number;
  challenge_id: number;
  category: string;
  status: string;
  team: number;
  won: boolean | null;
  team1_score: number | null;
  team2_score: number | null;
  winner_team: number | null;
  submitted_at: string | null;
  void_reason: string | null;
  players: ProfileMatchPlayer[];
}

export interface TrophyEntry {
  tournamentId: number;
  tournamentTitle: string;
  category: string;
  placement: "champion" | "runner_up" | "third_place";
}

export const PROFILE_MATCH_PAGE_SIZE = 50;

export interface ProfileMatchPagination {
  offset: number;
  limit: number;
  total: number;
  hasMore: boolean;
  nextOffset: number | null;
}

export interface PublicProfileData {
  player: {
    id: number;
    student_id: string;
    name: string;
    gender: string;
    role: string;
  };
  currentSeason: LeaderboardSeasonRef;
  categories: ProfileCategory[];
  archivedSeasons: {
    season: LeaderboardSeasonRef;
    categories: Omit<ProfileCategory, "tier" | "rank">[];
  }[];
  matches: ProfileMatch[];
  matchPagination: ProfileMatchPagination;
  trophies: TrophyEntry[];
}

export type ProfileOutcome =
  | { ok: true; profile: PublicProfileData }
  | { ok: false; status: number; error: string; message: string };

function notFound(): ProfileOutcome {
  return { ok: false, status: 404, error: "not_found", message: "Player not found." };
}

async function rankFor(
  env: { DB: D1Database },
  seasonId: number,
  category: Category,
  userId: number,
  matches: number,
): Promise<number | null> {
  if (rankingTier(matches) !== "ranked") {
    return null;
  }
  const rows = (
    await env.DB.prepare(
      "SELECT r.user_id, r.rating, r.matches FROM ratings r JOIN users u ON u.id = r.user_id " +
        "WHERE r.season_id = ? AND r.category = ? AND u.status = 'active'",
    )
      .bind(seasonId, category)
      .all<{ user_id: number; rating: number; matches: number }>()
  ).results;
  const sorted = sortLeaderboardEntries(
    rows.map((r) => ({ userId: r.user_id, rating: r.rating, matches: r.matches })),
  );
  const index = sorted.findIndex((e) => e.userId === userId);
  return index >= 0 ? index + 1 : null;
}

export async function getPublicProfile(
  env: { DB: D1Database },
  rawId: string | null,
  now: Date = new Date(),
  offset = 0,
): Promise<ProfileOutcome> {
  if (rawId === null || !/^\d+$/.test(rawId)) {
    return notFound();
  }
  const userId = Number(rawId);
  if (!Number.isInteger(userId) || userId <= 0) {
    return notFound();
  }

  const user = await env.DB.prepare(
    "SELECT id, student_id, name, gender, role, status FROM users WHERE id = ?",
  )
    .bind(userId)
    .first<{
      id: number;
      student_id: string;
      name: string;
      gender: string;
      role: string;
      status: string;
    }>();
  if (!user || user.status !== "active") {
    return notFound();
  }

  const currentSeason =
    (await resolveLeaderboardSeason(env, null, now)) ??
    (() => {
      const period = seasonPeriodForInstant(now);
      return {
        id: null,
        label: period.label,
        starts_on: period.startsOn,
        ends_on: period.endsOn,
      };
    })();

  const categories: ProfileCategory[] = [];
  if (currentSeason.id !== null) {
    const rows = (
      await env.DB.prepare(
        "SELECT category, rating, matches, wins, losses FROM ratings WHERE user_id = ? AND season_id = ?",
      )
        .bind(userId, currentSeason.id)
        .all<{
          category: string;
          rating: number;
          matches: number;
          wins: number;
          losses: number;
        }>()
    ).results;
    const byCategory = new Map(rows.map((r) => [r.category, r]));
    for (const category of CATEGORIES) {
      const row = byCategory.get(category);
      if (!row) continue;
      categories.push({
        category,
        rating: row.rating,
        matches: row.matches,
        wins: row.wins,
        losses: row.losses,
        win_rate: winRate(row.wins, row.matches),
        tier: rankingTier(row.matches),
        rank: await rankFor(env, currentSeason.id, category, userId, row.matches),
      });
    }
  }

  const archivedSeasonRows = (
    await env.DB.prepare(
      "SELECT DISTINCT s.id, s.label, s.starts_on, s.ends_on FROM season_archive a JOIN seasons s ON s.id = a.season_id " +
        "WHERE a.user_id = ? ORDER BY s.starts_on DESC",
    )
      .bind(userId)
      .all<{ id: number; label: string; starts_on: string; ends_on: string }>()
  ).results;

  const archivedSeasons = [];
  for (const seasonRow of archivedSeasonRows) {
    const rows = (
      await env.DB.prepare(
        "SELECT category, rating, matches, wins, losses FROM season_archive WHERE user_id = ? AND season_id = ?",
      )
        .bind(userId, seasonRow.id)
        .all<{
          category: string;
          rating: number;
          matches: number;
          wins: number;
          losses: number;
        }>()
    ).results;
    const byCategory = new Map(rows.map((r) => [r.category, r]));
    archivedSeasons.push({
      season: {
        id: seasonRow.id,
        label: seasonRow.label,
        starts_on: seasonRow.starts_on,
        ends_on: seasonRow.ends_on,
      },
      categories: CATEGORIES.filter((c) => byCategory.has(c)).map((category) => {
        const row = byCategory.get(category)!;
        return {
          category,
          rating: row.rating,
          matches: row.matches,
          wins: row.wins,
          losses: row.losses,
          win_rate: winRate(row.wins, row.matches),
        };
      }),
    });
  }

  const matchTotal =
    (
      await env.DB.prepare(
        "SELECT COUNT(*) AS total FROM matches m JOIN match_participants mp ON mp.match_id = m.id " +
          "WHERE mp.user_id = ? AND m.status IN ('completed', 'voided')",
      )
        .bind(userId)
        .first<{ total: number }>()
    )?.total ?? 0;

  const matchRows = (
    await env.DB.prepare(
      "SELECT m.id AS match_id, m.challenge_id, m.category, m.status, m.submitted_at, m.void_reason, " +
        "mp.team, g.team1_score, g.team2_score, g.winner_team " +
        "FROM matches m JOIN match_participants mp ON mp.match_id = m.id " +
        "LEFT JOIN game_records g ON g.match_id = m.id AND g.game_no = 1 " +
        "WHERE mp.user_id = ? AND m.status IN ('completed', 'voided') " +
        "ORDER BY COALESCE(m.submitted_at, m.updated_at) DESC, m.id DESC LIMIT ? OFFSET ?",
    )
      .bind(userId, PROFILE_MATCH_PAGE_SIZE, offset)
      .all<{
        match_id: number;
        challenge_id: number;
        category: string;
        status: string;
        submitted_at: string | null;
        void_reason: string | null;
        team: number;
        team1_score: number | null;
        team2_score: number | null;
        winner_team: number | null;
      }>()
  ).results;

  const matches: ProfileMatch[] = [];
  for (const row of matchRows) {
    const players = (
      await env.DB.prepare(
        "SELECT mp.user_id, mp.team, u.student_id, u.name FROM match_participants mp JOIN users u ON u.id = mp.user_id " +
          "WHERE mp.match_id = ? ORDER BY mp.team ASC, mp.user_id ASC",
      )
        .bind(row.match_id)
        .all<{
          user_id: number;
          team: number;
          student_id: string;
          name: string;
        }>()
    ).results;
    matches.push({
      match_id: row.match_id,
      challenge_id: row.challenge_id,
      category: row.category,
      status: row.status,
      team: row.team,
      won: row.status === "completed" && row.winner_team !== null ? row.team === row.winner_team : null,
      team1_score: row.team1_score,
      team2_score: row.team2_score,
      winner_team: row.winner_team,
      submitted_at: row.submitted_at,
      void_reason: row.void_reason,
      players: players.map((p) => ({
        user_id: p.user_id,
        student_id: p.student_id,
        name: p.name,
        team: p.team,
      })),
    });
  }

  // Trophies from completed tournaments: champion / runner-up from the
  // final, third place from the 3rd-place match (PRD §6.5). Tournament
  // results never affect season ratings — this is display-only placement.
  const trophyFixtures = (
    await env.DB.prepare(
      "SELECT f.id, f.tournament_id, f.category, f.round_label, f.is_third_place, f.winner_team, t.title AS tournament_title " +
        "FROM fixtures f JOIN tournaments t ON t.id = f.tournament_id " +
        "WHERE t.status = 'completed' AND (f.round_label = 'Final' OR f.is_third_place = 1) " +
        "AND EXISTS (SELECT 1 FROM fixture_participants mp WHERE mp.fixture_id = f.id AND mp.user_id = ?) " +
        "ORDER BY t.starts_on DESC, f.category ASC, f.id ASC",
    )
      .bind(userId)
      .all<{
        id: number;
        tournament_id: number;
        category: string;
        round_label: string;
        is_third_place: number;
        winner_team: number | null;
        tournament_title: string;
      }>()
  ).results;

  const trophies: TrophyEntry[] = [];
  for (const fixture of trophyFixtures) {
    if (fixture.winner_team === null) continue;
    const teams = (
      await env.DB.prepare(
        "SELECT user_id, team FROM fixture_participants WHERE fixture_id = ?",
      )
        .bind(fixture.id)
        .all<{ user_id: number; team: number }>()
    ).results;
    const myTeam = teams.find((t) => t.user_id === userId)?.team;
    if (myTeam === undefined) continue;
    const won = myTeam === fixture.winner_team;
    if (fixture.is_third_place === 1) {
      if (won) {
        trophies.push({
          tournamentId: fixture.tournament_id,
          tournamentTitle: fixture.tournament_title,
          category: fixture.category,
          placement: "third_place",
        });
      }
    } else {
      trophies.push({
        tournamentId: fixture.tournament_id,
        tournamentTitle: fixture.tournament_title,
        category: fixture.category,
        placement: won ? "champion" : "runner_up",
      });
    }
  }

  const hasMore = offset + matches.length < matchTotal;
  const matchPagination: ProfileMatchPagination = {
    offset,
    limit: PROFILE_MATCH_PAGE_SIZE,
    total: matchTotal,
    hasMore,
    nextOffset: hasMore ? offset + matches.length : null,
  };

  return {
    ok: true,
    profile: {
      player: {
        id: user.id,
        student_id: user.student_id,
        name: user.name,
        gender: user.gender,
        role: user.role,
      },
      currentSeason,
      categories,
      archivedSeasons,
      matches,
      matchPagination,
      trophies,
    },
  };
}

function parseOffset(rawOffset: string | null): number | null {
  if (rawOffset === null) return 0;
  if (!/^\d+$/.test(rawOffset)) return null;
  const offset = Number(rawOffset);
  return Number.isSafeInteger(offset) ? offset : null;
}

export const onRequestPublicProfile: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const offset = parseOffset(new URL(request.url).searchParams.get("offset"));
  if (offset === null) {
    return Response.json(
      {
        error: "validation_error",
        message: "offset must be a non-negative integer.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  const rawId = Array.isArray(params.id) ? null : (params.id ?? null);
  const outcome = await getPublicProfile(env, rawId, new Date(), offset);
  if (!outcome.ok) {
    return Response.json(
      { error: outcome.error, message: outcome.message },
      { status: outcome.status, headers: { "Cache-Control": "no-store" } },
    );
  }
  return Response.json(
    { profile: outcome.profile },
    { headers: { "Cache-Control": "no-store" } },
  );
};
