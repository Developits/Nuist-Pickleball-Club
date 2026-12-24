import type { Category } from "../../src/lib/category.ts";
import {
  computeRatingUpdates,
  type RatingUpdate,
} from "../../src/lib/rating.ts";
import { applyMatchResult } from "./applyResult.ts";
import {
  ALL_APPROVED_SQL,
  expireChallengeIfStale,
  involvedUserIds,
  loadChallenge,
  parseChallengeId,
  serializeChallenge,
  type ChallengeRow,
} from "./challenges.ts";
import {
  requireAuthenticatedUser,
  requireSupervisor,
  type AuthGuardEnv,
} from "./authGuard.ts";
import { createNotifications } from "./notifications.ts";
import { replayMatchScoring } from "./everydayScoring.ts";
import { currentGame } from "../../src/lib/scoring.ts";

export const CORRECTION_WINDOW_MS = 10 * 60 * 1000;

export interface MatchRow {
  id: number;
  challenge_id: number;
  category: string;
  status: string;
  referee_id: number;
  correction_deadline: string | null;
  submitted_at: string | null;
  setup_json: string | null;
  voided_at: string | null;
  voided_by: number | null;
  void_reason: string | null;
  created_at: string;
  updated_at: string;
}

interface GameRow {
  id: number;
  match_id: number;
  game_no: number;
  team1_score: number;
  team2_score: number;
  winner_team: number;
  correction_count: number;
}

interface ParticipantRow {
  userId: number;
  team: number;
}

interface AdjustmentRow {
  id: number;
  match_key: string;
  season_id: number;
  category: string;
  user_id: number;
  team: number;
  kind: string;
  rating_before: number;
  rating_after: number;
  delta: number;
  expected_score: number;
}

interface RatingRow {
  user_id: number;
  rating: number;
  matches: number;
  wins: number;
  losses: number;
}

function jsonError(status: number, error: string, message: string): Response {
  return Response.json(
    { error, message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function jsonOk(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function loadMatch(
  env: { DB: D1Database },
  id: number,
): Promise<MatchRow | null> {
  return env.DB.prepare(
    "SELECT id, challenge_id, category, status, referee_id, setup_json, correction_deadline, submitted_at, voided_at, voided_by, void_reason, created_at, updated_at FROM matches WHERE id = ?",
  )
    .bind(id)
    .first<MatchRow>();
}

async function loadParticipants(
  env: { DB: D1Database },
  matchId: number,
): Promise<ParticipantRow[]> {
  return (
    await env.DB.prepare(
      "SELECT user_id AS userId, team FROM match_participants WHERE match_id = ? ORDER BY team ASC, user_id ASC",
    )
      .bind(matchId)
      .all<ParticipantRow>()
  ).results;
}

async function loadGame(
  env: { DB: D1Database },
  matchId: number,
): Promise<GameRow | null> {
  return env.DB.prepare(
    "SELECT id, match_id, game_no, team1_score, team2_score, winner_team, correction_count FROM game_records WHERE match_id = ? AND game_no = 1",
  )
    .bind(matchId)
    .first<GameRow>();
}

async function challengePayload(
  env: { DB: D1Database },
  challengeId: number,
): Promise<Record<string, unknown>> {
  const challenge = (await loadChallenge(env, challengeId))!;
  return serializeChallenge(env, challenge);
}

// ---------------------------------------------------------------------------
// Score validation (everyday: single game to 11, win by 2 — PRD §4.3)
// ---------------------------------------------------------------------------

export function validateFinalScore(
  team1Score: number,
  team2Score: number,
): { ok: true; winner: 1 | 2 } | { ok: false; message: string } {
  if (
    !Number.isInteger(team1Score) ||
    !Number.isInteger(team2Score) ||
    team1Score < 0 ||
    team2Score < 0
  ) {
    return { ok: false, message: "Scores must be non-negative integers." };
  }
  if (team1Score === team2Score) {
    return {
      ok: false,
      message: "Final score must reach 11 points with a 2-point lead.",
    };
  }
  const winner: 1 | 2 = team1Score > team2Score ? 1 : 2;
  const winnerScore = Math.max(team1Score, team2Score);
  const loserScore = Math.min(team1Score, team2Score);
  if (winnerScore < 11 || winnerScore - loserScore < 2) {
    return {
      ok: false,
      message: "Final score must reach 11 points with a 2-point lead.",
    };
  }
  return { ok: true, winner };
}

type ScoreBody =
  | { ok: true; team1Score: number; team2Score: number }
  | { ok: false; message: string };

function parseScoreBody(value: unknown): ScoreBody {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, message: "Request body must be a JSON object." };
  }
  const fields = value as Record<string, unknown>;
  const unexpected = Object.keys(fields).filter(
    (k) => k !== "team1Score" && k !== "team2Score",
  );
  if (unexpected.length > 0) {
    return {
      ok: false,
      message: `Unexpected field(s): ${unexpected.join(", ")}.`,
    };
  }
  const { team1Score, team2Score } = fields;
  if (typeof team1Score !== "number" || typeof team2Score !== "number") {
    return { ok: false, message: "team1Score and team2Score are required numbers." };
  }
  const validated = validateFinalScore(team1Score, team2Score);
  if (!validated.ok) {
    return validated;
  }
  return { ok: true, team1Score, team2Score };
}

async function parseScoreRequest(
  request: Request,
): Promise<{ team1Score: number; team2Score: number } | Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "validation_error", "Request body must be valid JSON.");
  }
  const parsed = parseScoreBody(body);
  if (!parsed.ok) {
    return jsonError(400, "validation_error", parsed.message);
  }
  return { team1Score: parsed.team1Score, team2Score: parsed.team2Score };
}

// ---------------------------------------------------------------------------
// Start (referee only, gated on every acceptance — T-303/T-304)
// ---------------------------------------------------------------------------

export const onRequestStartChallenge: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const id = parseChallengeId(params);
  if (id === null) {
    return jsonError(404, "not_found", "Challenge not found.");
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const loaded = await loadChallenge(env, id);
  if (!loaded) {
    return jsonError(404, "not_found", "Challenge not found.");
  }
  const challenge: ChallengeRow = await expireChallengeIfStale(env, loaded, now);

  const involved = await involvedUserIds(env, challenge);
  if (!involved.includes(guard.user.id)) {
    return jsonError(403, "forbidden", "You are not part of this challenge.");
  }
  if (guard.user.id !== challenge.referee_id) {
    return jsonError(
      403,
      "forbidden",
      "Only the assigned referee can start this match.",
    );
  }
  if (challenge.status === "expired") {
    return jsonError(409, "conflict", "Challenge has expired.");
  }
  if (challenge.status !== "accepted") {
    return jsonError(
      409,
      "conflict",
      "Challenge cannot be started until every player and the referee have accepted.",
    );
  }

  // Keep the accepted roster and match creation in one transaction. An edit
  // or another start that wins first must make every statement a no-op.
  const ready = `id = ? AND status = 'accepted' AND match_id IS NULL
    AND referee_id = ? AND expires_at = ? AND expires_at > ? AND ${ALL_APPROVED_SQL}`;
  const snapshot = [id, guard.user.id, challenge.expires_at, new Date().toISOString()];
  const [created] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO matches (challenge_id, category, status, referee_id, created_at, updated_at)
       SELECT id, category, 'started', referee_id, ?, ? FROM challenges WHERE ${ready}`,
    ).bind(nowIso, nowIso, ...snapshot),
    env.DB.prepare(
      `INSERT INTO match_participants (match_id, user_id, team)
       SELECT m.id, p.user_id, p.team FROM matches m
       JOIN challenge_participants p ON p.challenge_id = m.challenge_id
       WHERE m.challenge_id IN (SELECT id FROM challenges WHERE ${ready})`,
    ).bind(...snapshot),
    env.DB.prepare(
      `UPDATE challenges SET status = 'started', updated_at = ?,
       match_id = (SELECT id FROM matches WHERE challenge_id = ?) WHERE ${ready}`,
    ).bind(nowIso, id, ...snapshot),
  ]);
  if (!created.meta.changes) {
    return jsonError(409, "conflict", "Challenge changed; reload before starting.");
  }
  const matchId = created.meta.last_row_id;

  const participants = await loadParticipants(env, matchId);
  await createNotifications(
    env,
    participants.map((p) => p.userId),
    "challenge_started",
    { challengeId: challenge.id, matchId, category: challenge.category },
  );

  return jsonOk({ challenge: await challengePayload(env, challenge.id) }, 201);
};

// ---------------------------------------------------------------------------
// Submit final score (referee only) — ratings applied via T-205 first,
// then the completion batch; a crash between them is recovered by
// resubmitting (applyMatchResult reports alreadyApplied, then the
// completion batch writes the game/match/challenge rows).
// ---------------------------------------------------------------------------

export const onRequestSubmitScore: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const matchId = parseChallengeId(params);
  if (matchId === null) {
    return jsonError(404, "not_found", "Match not found.");
  }

  const match = await loadMatch(env, matchId);
  if (!match) {
    return jsonError(404, "not_found", "Match not found.");
  }
  if (guard.user.id !== match.referee_id) {
    return jsonError(
      403,
      "forbidden",
      "Only the assigned referee can enter the score.",
    );
  }
  if (match.status !== "started") {
    return jsonError(409, "conflict", "Match has already been completed.");
  }

  const parsed = await parseScoreRequest(request);
  if (parsed instanceof Response) {
    return parsed;
  }
  const validated = validateFinalScore(parsed.team1Score, parsed.team2Score);
  if (!validated.ok) {
    return jsonError(400, "validation_error", validated.message);
  }

  // Live-scored matches (Epic 11): the submitted score must match the
  // rally-replayed final score.
  const replayed = await replayMatchScoring(env, match);
  if (replayed) {
    if (!replayed.state.complete) {
      return jsonError(
        409,
        "conflict",
        "Finish the game in live scoring before submitting.",
      );
    }
    const [s1, s2] = currentGame(replayed.state).scores;
    if (s1 !== parsed.team1Score || s2 !== parsed.team2Score) {
      return jsonError(
        400,
        "validation_error",
        `Score does not match live scoring (${s1}-${s2}).`,
      );
    }
  }

  const participants = await loadParticipants(env, matchId);
  const team1Ids = participants.filter((p) => p.team === 1).map((p) => p.userId);
  const team2Ids = participants.filter((p) => p.team === 2).map((p) => p.userId);

  const applied = await applyMatchResult(env, {
    matchKey: `match:${matchId}`,
    category: match.category as Category,
    team1: team1Ids.map((userId) => ({ userId })),
    team2: team2Ids.map((userId) => ({ userId })),
    winner: validated.winner,
  });

  const now = new Date();
  const nowIso = now.toISOString();
  const correctionDeadline = new Date(
    now.getTime() + CORRECTION_WINDOW_MS,
  ).toISOString();

  try {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO game_records (match_id, game_no, team1_score, team2_score, winner_team, correction_count, created_at, updated_at) " +
          "VALUES (?, 1, ?, ?, ?, 0, ?, ?)",
      ).bind(
        matchId,
        parsed.team1Score,
        parsed.team2Score,
        validated.winner,
        nowIso,
        nowIso,
      ),
      env.DB.prepare(
        "UPDATE matches SET status = 'completed', submitted_at = ?, correction_deadline = ?, updated_at = ? WHERE id = ? AND status = 'started'",
      ).bind(nowIso, correctionDeadline, nowIso, matchId),
      env.DB.prepare(
        "UPDATE challenges SET status = 'completed', updated_at = ? WHERE id = ?",
      ).bind(nowIso, match.challenge_id),
    ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("UNIQUE")) {
      return jsonError(409, "conflict", "Score has already been submitted.");
    }
    throw error;
  }

  await createNotifications(
    env,
    participants.map((p) => p.userId),
    "match_result",
    { challengeId: match.challenge_id, matchId, category: match.category },
  );

  return jsonOk({
    challenge: await challengePayload(env, match.challenge_id),
    alreadyApplied: applied.alreadyApplied,
  });
};

// ---------------------------------------------------------------------------
// Score correction within the typo window: reverse the effective applied
// adjustments and re-apply the corrected result in ONE batch (reversal
// rows carry kind='reversal'). Ratings are recomputed from the reversed
// state, so intervening matches are preserved (delta arithmetic).
// ---------------------------------------------------------------------------

async function loadEffectiveAdjustments(
  env: { DB: D1Database },
  matchKey: string,
): Promise<AdjustmentRow[]> {
  return (
    await env.DB.prepare(
      "SELECT id, match_key, season_id, category, user_id, team, kind, rating_before, rating_after, delta, expected_score " +
        "FROM rating_adjustments WHERE match_key = ? OR match_key LIKE ? ORDER BY id ASC",
    )
      .bind(matchKey, `${matchKey}:%`)
      .all<AdjustmentRow>()
  ).results;
}

export const onRequestCorrectScore: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const matchId = parseChallengeId(params);
  if (matchId === null) {
    return jsonError(404, "not_found", "Match not found.");
  }

  const match = await loadMatch(env, matchId);
  if (!match) {
    return jsonError(404, "not_found", "Match not found.");
  }
  if (guard.user.id !== match.referee_id) {
    return jsonError(
      403,
      "forbidden",
      "Only the assigned referee can correct the score.",
    );
  }
  if (match.status !== "completed") {
    return jsonError(409, "conflict", "Match has no submitted score to correct.");
  }
  const now = new Date();
  if (
    !match.correction_deadline ||
    now.toISOString() > match.correction_deadline
  ) {
    return jsonError(409, "conflict", "Correction window has closed.");
  }

  const parsed = await parseScoreRequest(request);
  if (parsed instanceof Response) {
    return parsed;
  }
  const validated = validateFinalScore(parsed.team1Score, parsed.team2Score);
  if (!validated.ok) {
    return jsonError(400, "validation_error", validated.message);
  }

  const game = await loadGame(env, matchId);
  if (!game) {
    return jsonError(409, "conflict", "Match has no submitted score to correct.");
  }
  if (
    game.team1_score === parsed.team1Score &&
    game.team2_score === parsed.team2Score
  ) {
    return jsonOk({ challenge: await challengePayload(env, match.challenge_id) });
  }

  const matchKey = `match:${matchId}`;
  const participants = await loadParticipants(env, matchId);
  const adjustments = await loadEffectiveAdjustments(env, matchKey);
  if (adjustments.length === 0) {
    return jsonError(409, "conflict", "Match result has not been applied yet.");
  }
  const seasonId = adjustments[0].season_id;
  const category = match.category as Category;

  const currentRatings = new Map<number, RatingRow>();
  for (const p of participants) {
    const row = await env.DB.prepare(
      "SELECT user_id, rating, matches, wins, losses FROM ratings WHERE user_id = ? AND season_id = ? AND category = ?",
    )
      .bind(p.userId, seasonId, category)
      .first<RatingRow>();
    if (!row) {
      console.error("correction_failed");
      return jsonError(500, "internal_error", "Correction failed. Please try again.");
    }
    currentRatings.set(p.userId, row);
  }

  // Net effective delta/stats from all adjustment rows for this match.
  interface Effective {
    netDelta: number;
    netMatches: number;
    lastApplyExpected: number;
  }
  const effective = new Map<number, Effective>();
  for (const row of adjustments) {
    const entry = effective.get(row.user_id) ?? {
      netDelta: 0,
      netMatches: 0,
      lastApplyExpected: row.expected_score,
    };
    entry.netDelta += row.delta;
    entry.netMatches += row.kind === "reversal" ? -1 : 1;
    if (row.kind === "apply") entry.lastApplyExpected = row.expected_score;
    effective.set(row.user_id, entry);
  }

  const reversedRating = new Map<number, number>();
  const reversedStats = new Map<
    number,
    { matches: number; wins: number; losses: number }
  >();
  for (const p of participants) {
    const current = currentRatings.get(p.userId)!;
    const eff = effective.get(p.userId);
    if (!eff) {
      console.error("correction_failed");
      return jsonError(500, "internal_error", "Correction failed. Please try again.");
    }
    const wasWin = p.team === game.winner_team;
    reversedRating.set(p.userId, current.rating - eff.netDelta);
    reversedStats.set(p.userId, {
      matches: current.matches - eff.netMatches,
      wins: current.wins - (wasWin ? 1 : 0),
      losses: current.losses - (wasWin ? 0 : 1),
    });
  }

  const team1Ids = participants.filter((p) => p.team === 1).map((p) => p.userId);
  const team2Ids = participants.filter((p) => p.team === 2).map((p) => p.userId);
  const corrected = computeRatingUpdates({
    category,
    team1: team1Ids.map((userId) => ({
      userId,
      rating: reversedRating.get(userId)!,
    })),
    team2: team2Ids.map((userId) => ({
      userId,
      rating: reversedRating.get(userId)!,
    })),
    winner: validated.winner,
  });
  const correctedByUser = new Map(
    corrected.updates.map((u: RatingUpdate) => [u.userId, u]),
  );

  const revision = game.correction_count + 1;
  const nowIso = now.toISOString();
  const statements: D1PreparedStatement[] = [];

  for (const p of participants) {
    const current = currentRatings.get(p.userId)!;
    const eff = effective.get(p.userId)!;
    const reversed = reversedRating.get(p.userId)!;
    const revStats = reversedStats.get(p.userId)!;
    const correctedUpdate = correctedByUser.get(p.userId)!;
    const isWin = p.team === validated.winner;
    const finalMatches = revStats.matches + 1;
    const finalWins = revStats.wins + (isWin ? 1 : 0);
    const finalLosses = revStats.losses + (isWin ? 0 : 1);

    statements.push(
      env.DB.prepare(
        "INSERT INTO ratings (user_id, season_id, category, rating, matches, wins, losses) VALUES (?, ?, ?, ?, ?, ?, ?) " +
          "ON CONFLICT(user_id, season_id, category) DO UPDATE SET rating = excluded.rating, matches = excluded.matches, " +
          "wins = excluded.wins, losses = excluded.losses, updated_at = datetime('now')",
      ).bind(
        p.userId,
        seasonId,
        category,
        correctedUpdate.after,
        finalMatches,
        finalWins,
        finalLosses,
      ),
      env.DB.prepare(
        "INSERT INTO rating_adjustments (match_key, season_id, category, user_id, team, kind, rating_before, rating_after, delta, expected_score) " +
          "VALUES (?, ?, ?, ?, ?, 'reversal', ?, ?, ?, ?)",
      ).bind(
        `${matchKey}:correction-${revision}:reversal`,
        seasonId,
        category,
        p.userId,
        p.team,
        current.rating,
        reversed,
        -eff.netDelta,
        eff.lastApplyExpected,
      ),
      env.DB.prepare(
        "INSERT INTO rating_adjustments (match_key, season_id, category, user_id, team, kind, rating_before, rating_after, delta, expected_score) " +
          "VALUES (?, ?, ?, ?, ?, 'apply', ?, ?, ?, ?)",
      ).bind(
        `${matchKey}:correction-${revision}`,
        seasonId,
        category,
        p.userId,
        p.team,
        reversed,
        correctedUpdate.after,
        correctedUpdate.delta,
        p.team === 1 ? corrected.expectedTeam1 : corrected.expectedTeam2,
      ),
    );
  }

  statements.push(
    env.DB.prepare(
      "UPDATE game_records SET team1_score = ?, team2_score = ?, winner_team = ?, correction_count = ?, updated_at = ? WHERE match_id = ? AND game_no = 1",
    ).bind(
      parsed.team1Score,
      parsed.team2Score,
      validated.winner,
      revision,
      nowIso,
      matchId,
    ),
  );

  try {
    await env.DB.batch(statements);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("UNIQUE")) {
      return jsonError(
        409,
        "conflict",
        "Score was just corrected. Refresh to see the latest result.",
      );
    }
    throw error;
  }

  await createNotifications(
    env,
    participants.map((p) => p.userId),
    "match_corrected",
    { challengeId: match.challenge_id, matchId, category: match.category },
  );

  return jsonOk({ challenge: await challengePayload(env, match.challenge_id) });
}

// ---------------------------------------------------------------------------
// Supervisor void (T-306): reverse the match's NET rating effect (across
// any correction chain) with compensating 'reversal' adjustments, mark
// match + challenge voided, and audit — all in one batch. Reason is
// mandatory. Original adjustments stay immutable.
// ---------------------------------------------------------------------------

export const onRequestVoidMatch: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireSupervisor(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const actor = guard.user;

  const matchId = parseChallengeId(params);
  if (matchId === null) {
    return jsonError(404, "not_found", "Match not found.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "validation_error", "Request body must be valid JSON.");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return jsonError(400, "validation_error", "Request body must be a JSON object.");
  }
  const fields = body as Record<string, unknown>;
  const unexpected = Object.keys(fields).filter((k) => k !== "reason");
  if (unexpected.length > 0) {
    return jsonError(
      400,
      "validation_error",
      `Unexpected field(s): ${unexpected.join(", ")}.`,
    );
  }
  const reason =
    typeof fields.reason === "string" ? fields.reason.trim() : "";
  if (reason.length === 0 || reason.length > 500) {
    return jsonError(
      400,
      "validation_error",
      "reason is required (1-500 characters).",
    );
  }

  const match = await loadMatch(env, matchId);
  if (!match) {
    return jsonError(404, "not_found", "Match not found.");
  }
  if (match.status === "voided") {
    return jsonError(409, "conflict", "Match result is already voided.");
  }
  if (match.status !== "completed") {
    return jsonError(
      409,
      "conflict",
      "Only a completed result can be voided.",
    );
  }
  const game = await loadGame(env, matchId);
  if (!game) {
    return jsonError(409, "conflict", "Match result has not been applied yet.");
  }

  const matchKey = `match:${matchId}`;
  const participants = await loadParticipants(env, matchId);
  const adjustments = await loadEffectiveAdjustments(env, matchKey);
  if (adjustments.length === 0) {
    return jsonError(409, "conflict", "Match result has not been applied yet.");
  }
  const seasonId = adjustments[0].season_id;
  const category = match.category as Category;

  interface NetEffect {
    netDelta: number;
    netMatches: number;
    lastApplyExpected: number;
  }
  const effective = new Map<number, NetEffect>();
  for (const row of adjustments) {
    const entry = effective.get(row.user_id) ?? {
      netDelta: 0,
      netMatches: 0,
      lastApplyExpected: row.expected_score,
    };
    entry.netDelta += row.delta;
    entry.netMatches += row.kind === "reversal" ? -1 : 1;
    if (row.kind === "apply") entry.lastApplyExpected = row.expected_score;
    effective.set(row.user_id, entry);
  }

  const statements: D1PreparedStatement[] = [];
  const nowIso = new Date().toISOString();
  for (const p of participants) {
    const current = await env.DB.prepare(
      "SELECT user_id, rating, matches, wins, losses FROM ratings WHERE user_id = ? AND season_id = ? AND category = ?",
    )
      .bind(p.userId, seasonId, category)
      .first<RatingRow>();
    const eff = effective.get(p.userId);
    if (!current || !eff) {
      console.error("void_failed");
      return jsonError(500, "internal_error", "Void failed. Please try again.");
    }
    const wasWin = p.team === game.winner_team ? 1 : 0;
    const finalRating = current.rating - eff.netDelta;
    const finalMatches = current.matches - eff.netMatches;
    const finalWins = current.wins - wasWin * eff.netMatches;
    const finalLosses = current.losses - (1 - wasWin) * eff.netMatches;
    if (finalMatches < 0 || finalWins < 0 || finalLosses < 0) {
      console.error("void_failed");
      return jsonError(500, "internal_error", "Void failed. Please try again.");
    }

    statements.push(
      env.DB.prepare(
        "INSERT INTO ratings (user_id, season_id, category, rating, matches, wins, losses) VALUES (?, ?, ?, ?, ?, ?, ?) " +
          "ON CONFLICT(user_id, season_id, category) DO UPDATE SET rating = excluded.rating, matches = excluded.matches, " +
          "wins = excluded.wins, losses = excluded.losses, updated_at = datetime('now')",
      ).bind(p.userId, seasonId, category, finalRating, finalMatches, finalWins, finalLosses),
      env.DB.prepare(
        "INSERT INTO rating_adjustments (match_key, season_id, category, user_id, team, kind, rating_before, rating_after, delta, expected_score) " +
          "VALUES (?, ?, ?, ?, ?, 'reversal', ?, ?, ?, ?)",
      ).bind(
        `${matchKey}:void`,
        seasonId,
        category,
        p.userId,
        p.team,
        current.rating,
        finalRating,
        -eff.netDelta,
        eff.lastApplyExpected,
      ),
    );
  }

  statements.push(
    env.DB.prepare(
      "UPDATE matches SET status = 'voided', voided_at = ?, voided_by = ?, void_reason = ?, updated_at = ? WHERE id = ? AND status = 'completed'",
    ).bind(nowIso, actor.id, reason, nowIso, matchId),
    env.DB.prepare(
      "UPDATE challenges SET status = 'voided', updated_at = ? WHERE id = ?",
    ).bind(nowIso, match.challenge_id),
    env.DB.prepare(
      "INSERT INTO audit_log (actor_id, actor_student_id, action, target_id, target_student_id, reason) VALUES (?, ?, 'match.void', ?, ?, ?)",
    ).bind(actor.id, actor.student_id, matchId, `match:${matchId}`, reason),
  );

  try {
    await env.DB.batch(statements);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("UNIQUE")) {
      return jsonError(409, "conflict", "Match result is already voided.");
    }
    throw error;
  }

  await createNotifications(
    env,
    [...participants.map((p) => p.userId), match.referee_id].filter(
      (id) => id !== actor.id,
    ),
    "match_voided",
    { challengeId: match.challenge_id, matchId, category: match.category },
  );

  return jsonOk({ challenge: await challengePayload(env, match.challenge_id) });
};
