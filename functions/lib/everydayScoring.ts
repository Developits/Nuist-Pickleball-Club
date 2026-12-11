import {
  applyRallyWithAdvance,
  createMatchScoringState,
  currentGame,
  replayRallyWinners,
  scoreAnnouncement,
  serveInfo,
  type MatchScoringState,
  type ScoringMatchConfig,
  type ScoringTeam,
} from "../../src/lib/scoring.ts";
import {
  CATEGORY_FORMAT,
  type Category,
} from "../../src/lib/category.ts";
import {
  requireAuthenticatedUser,
  type AuthGuardEnv,
} from "./authGuard.ts";

// ---------------------------------------------------------------------------
// Everyday-match live scoring: toss setup + append-only rally events,
// replayed through the shared side-out engine (src/lib/scoring.ts).
// A side switch happens the first time either team reaches 6 points.
// ---------------------------------------------------------------------------

export interface MatchSetup {
  tossCallTeam: ScoringTeam;
  tossResult: "heads" | "tails";
  tossWinnerTeam: ScoringTeam;
  winnerChoice: "serve" | "side";
  firstServingTeam: ScoringTeam;
  team1Side: "left" | "right";
  team1FirstServerId: number;
  team2FirstServerId: number;
}

interface MatchRow {
  id: number;
  challenge_id: number;
  category: string;
  status: string;
  referee_id: number;
  setup_json: string | null;
}

interface ParticipantRow {
  user_id: number;
  team: number;
}

interface EventRow {
  type: string;
  winner_team: number | null;
}

function jsonError(status: number, error: string, message: string): Response {
  return Response.json(
    { error, message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function jsonOk(body: unknown): Response {
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}

async function loadMatch(
  env: { DB: D1Database },
  matchId: number,
): Promise<MatchRow | null> {
  return env.DB.prepare(
    "SELECT id, challenge_id, category, status, referee_id, setup_json FROM matches WHERE id = ?",
  )
    .bind(matchId)
    .first<MatchRow>();
}

async function loadParticipants(
  env: { DB: D1Database },
  matchId: number,
): Promise<{ team1: number[]; team2: number[] }> {
  const rows = (
    await env.DB.prepare(
      "SELECT user_id, team FROM match_participants WHERE match_id = ? ORDER BY rowid ASC",
    )
      .bind(matchId)
      .all<ParticipantRow>()
  ).results;
  return {
    team1: rows.filter((r) => r.team === 1).map((r) => r.user_id),
    team2: rows.filter((r) => r.team === 2).map((r) => r.user_id),
  };
}

function otherTeam(team: ScoringTeam): ScoringTeam {
  return team === 1 ? 2 : 1;
}

// The engine starts doubles with the SECOND listed player serving first
// (0-0-2 tradition). Order each team so the picked first server is the one
// who actually serves first for that team: index 1 for the team serving
// first, index 0 for the receiving team (their first server on side-out).
function orderedIds(ids: number[], pickedId: number, servesFirst: boolean): number[] {
  if (ids.length === 1) return ids;
  const other = ids.find((id) => id !== pickedId)!;
  return servesFirst ? [other, pickedId] : [pickedId, other];
}

export function buildScoringConfig(
  category: string,
  team1: number[],
  team2: number[],
  setup: MatchSetup,
): ScoringMatchConfig {
  const first = setup.firstServingTeam;
  return {
    format: CATEGORY_FORMAT[category as Category],
    bestOfThree: false,
    firstServingTeam: first,
    team1UserIds: orderedIds(team1, setup.team1FirstServerId, first === 1),
    team2UserIds: orderedIds(team2, setup.team2FirstServerId, first === 2),
  };
}

export interface ReplayedScoring {
  setup: MatchSetup;
  state: MatchScoringState;
  rallyCount: number;
  sidesSwitched: boolean;
  teamOnLeft: ScoringTeam;
}

export async function replayMatchScoring(
  env: { DB: D1Database },
  match: MatchRow,
): Promise<ReplayedScoring | null> {
  if (!match.setup_json) return null;
  let setup: MatchSetup;
  try {
    setup = JSON.parse(match.setup_json) as MatchSetup;
  } catch {
    return null;
  }
  const { team1, team2 } = await loadParticipants(env, match.id);
  const config = buildScoringConfig(match.category, team1, team2, setup);
  const events = (
    await env.DB.prepare(
      "SELECT type, winner_team FROM match_rally_events WHERE match_id = ? ORDER BY seq ASC",
    )
      .bind(match.id)
      .all<EventRow>()
  ).results;

  // Single forward pass: apply each rally to the running state instead of
  // replaying from scratch per event (was O(n²) in rallies played). Undo is
  // rare, so it pays one replay of the remaining winners.
  const winners: ScoringTeam[] = [];
  let sidesSwitched = false;
  let state = createMatchScoringState(config);
  for (const event of events) {
    if (event.type === "rally" && (event.winner_team === 1 || event.winner_team === 2)) {
      winners.push(event.winner_team);
      state = applyRallyWithAdvance(state, event.winner_team);
      const [s1, s2] = currentGame(state).scores;
      if (s1 >= 6 || s2 >= 6) sidesSwitched = true;
    } else if (event.type === "undo") {
      winners.pop();
      state = replayRallyWinners(config, winners);
    }
  }

  const initialLeft: ScoringTeam = setup.team1Side === "left" ? 1 : 2;
  return {
    setup,
    state,
    rallyCount: winners.length,
    sidesSwitched,
    teamOnLeft: sidesSwitched ? otherTeam(initialLeft) : initialLeft,
  };
}

function serializeScoring(
  match: MatchRow,
  replayed: ReplayedScoring | null,
) {
  if (!replayed) {
    return {
      matchId: match.id,
      matchStatus: match.status,
      setup: null,
      scores: [0, 0] as [number, number],
      servingTeam: null as ScoringTeam | null,
      servingPlayerId: null as number | null,
      serverNumber: null as number | null,
      announcement: [] as number[],
      complete: false,
      winnerTeam: null as ScoringTeam | null,
      sidesSwitched: false,
      teamOnLeft: null as ScoringTeam | null,
      rallyCount: 0,
    };
  }
  const { state } = replayed;
  const serve = state.complete ? null : serveInfo(state);
  return {
    matchId: match.id,
    matchStatus: match.status,
    setup: replayed.setup,
    scores: currentGame(state).scores,
    servingTeam: serve?.team ?? null,
    servingPlayerId: serve?.playerUserId ?? null,
    serverNumber: serve?.serverNumber ?? null,
    announcement: scoreAnnouncement(state),
    complete: state.complete,
    winnerTeam: state.winner,
    sidesSwitched: replayed.sidesSwitched,
    teamOnLeft: replayed.teamOnLeft,
    rallyCount: replayed.rallyCount,
  };
}

export function parseMatchSetup(
  value: unknown,
  team1: number[],
  team2: number[],
): { ok: true; setup: MatchSetup } | { ok: false; message: string } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, message: "Request body must be a JSON object." };
  }
  const f = value as Record<string, unknown>;
  const fail = (message: string) => ({ ok: false as const, message });
  const isTeam = (v: unknown): v is ScoringTeam => v === 1 || v === 2;

  if (!isTeam(f.tossCallTeam)) return fail("tossCallTeam must be 1 or 2.");
  if (f.tossResult !== "heads" && f.tossResult !== "tails") {
    return fail("tossResult must be 'heads' or 'tails'.");
  }
  const expectedWinner: ScoringTeam =
    f.tossResult === "heads" ? f.tossCallTeam : otherTeam(f.tossCallTeam);
  if (!isTeam(f.tossWinnerTeam) || f.tossWinnerTeam !== expectedWinner) {
    return fail("tossWinnerTeam does not match the call and result.");
  }
  if (f.winnerChoice !== "serve" && f.winnerChoice !== "side") {
    return fail("winnerChoice must be 'serve' or 'side'.");
  }
  const expectedFirst: ScoringTeam =
    f.winnerChoice === "serve" ? expectedWinner : otherTeam(expectedWinner);
  if (!isTeam(f.firstServingTeam) || f.firstServingTeam !== expectedFirst) {
    return fail("firstServingTeam does not match the toss winner's choice.");
  }
  if (f.team1Side !== "left" && f.team1Side !== "right") {
    return fail("team1Side must be 'left' or 'right'.");
  }
  if (
    typeof f.team1FirstServerId !== "number" ||
    !team1.includes(f.team1FirstServerId)
  ) {
    return fail("team1FirstServerId must be a team 1 player.");
  }
  if (
    typeof f.team2FirstServerId !== "number" ||
    !team2.includes(f.team2FirstServerId)
  ) {
    return fail("team2FirstServerId must be a team 2 player.");
  }
  return {
    ok: true,
    setup: {
      tossCallTeam: f.tossCallTeam,
      tossResult: f.tossResult,
      tossWinnerTeam: f.tossWinnerTeam,
      winnerChoice: f.winnerChoice,
      firstServingTeam: f.firstServingTeam,
      team1Side: f.team1Side,
      team1FirstServerId: f.team1FirstServerId,
      team2FirstServerId: f.team2FirstServerId,
    },
  };
}

function parseMatchId(params: Record<string, string | string[]>): number | null {
  const raw = params.id;
  if (typeof raw !== "string") return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function loadMatchOr404(
  env: { DB: D1Database },
  params: Record<string, string | string[]>,
): Promise<MatchRow | Response> {
  const matchId = parseMatchId(params);
  if (matchId === null) return jsonError(404, "not_found", "Match not found.");
  const match = await loadMatch(env, matchId);
  if (!match) return jsonError(404, "not_found", "Match not found.");
  return match;
}

async function requireMatchReferee(
  request: Request,
  env: AuthGuardEnv,
  match: MatchRow,
): Promise<Response | null> {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) return guard.response;
  if (guard.user.id !== match.referee_id) {
    return jsonError(403, "forbidden", "Only the assigned referee can do this.");
  }
  return null;
}

async function nextSeq(env: { DB: D1Database }, matchId: number): Promise<number> {
  const row = await env.DB.prepare(
    "SELECT COALESCE(MAX(seq), 0) AS n FROM match_rally_events WHERE match_id = ?",
  )
    .bind(matchId)
    .first<{ n: number }>();
  return (row?.n ?? 0) + 1;
}

/** Optional client idempotency key for one tap (offline retry safety). */
function parseClientKey(raw: unknown): { key: string | null } | Response {
  if (raw === undefined || raw === null) return { key: null };
  if (typeof raw !== "string" || !/^[A-Za-z0-9-]{1,128}$/.test(raw)) {
    return jsonError(400, "validation_error", "clientKey must be a short token string.");
  }
  return { key: raw };
}

async function hasClientKey(
  env: { DB: D1Database },
  matchId: number,
  key: string,
): Promise<boolean> {
  const row = await env.DB.prepare(
    "SELECT id FROM match_rally_events WHERE match_id = ? AND client_key = ?",
  )
    .bind(matchId, key)
    .first<{ id: number }>();
  return row !== null;
}

function isUniqueError(error: unknown): boolean {
  return error instanceof Error && error.message.includes("UNIQUE");
}

export const onRequestGetMatchScoring: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const matchOrError = await loadMatchOr404(env, params);
  if (matchOrError instanceof Response) return matchOrError;
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) return guard.response;
  const { team1, team2 } = await loadParticipants(env, matchOrError.id);
  const involved = [...team1, ...team2, matchOrError.referee_id];
  if (!involved.includes(guard.user.id)) {
    return jsonError(403, "forbidden", "You are not part of this match.");
  }
  const replayed = await replayMatchScoring(env, matchOrError);
  return jsonOk({ scoring: serializeScoring(matchOrError, replayed) });
};

export const onRequestPostMatchSetup: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const matchOrError = await loadMatchOr404(env, params);
  if (matchOrError instanceof Response) return matchOrError;
  const match = matchOrError;
  const forbidden = await requireMatchReferee(request, env, match);
  if (forbidden) return forbidden;
  if (match.status !== "started") {
    return jsonError(409, "conflict", "Match is not in progress.");
  }
  if (match.setup_json) {
    return jsonError(409, "conflict", "Toss setup has already been completed.");
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "validation_error", "Request body must be valid JSON.");
  }
  const { team1, team2 } = await loadParticipants(env, match.id);
  const parsed = parseMatchSetup(body, team1, team2);
  if (!parsed.ok) return jsonError(400, "validation_error", parsed.message);

  const updated = await env.DB.prepare(
    "UPDATE matches SET setup_json = ?, updated_at = ? WHERE id = ? AND setup_json IS NULL",
  )
    .bind(JSON.stringify(parsed.setup), new Date().toISOString(), match.id)
    .run();
  if (updated.meta.changes === 0) {
    return jsonError(409, "conflict", "Toss setup has already been completed.");
  }
  const replayed = await replayMatchScoring(env, { ...match, setup_json: JSON.stringify(parsed.setup) });
  return jsonOk({ scoring: serializeScoring(match, replayed) });
};

export const onRequestPostMatchRally: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const matchOrError = await loadMatchOr404(env, params);
  if (matchOrError instanceof Response) return matchOrError;
  const match = matchOrError;
  const forbidden = await requireMatchReferee(request, env, match);
  if (forbidden) return forbidden;
  if (match.status !== "started") {
    return jsonError(409, "conflict", "Match is not in progress.");
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "validation_error", "Request body must be valid JSON.");
  }
  const winnerTeam = (body as { winnerTeam?: unknown })?.winnerTeam;
  if (winnerTeam !== 1 && winnerTeam !== 2) {
    return jsonError(400, "validation_error", "winnerTeam must be 1 or 2.");
  }
  const parsedKey = parseClientKey((body as { clientKey?: unknown })?.clientKey);
  if (parsedKey instanceof Response) return parsedKey;
  const replayed = await replayMatchScoring(env, match);
  if (!replayed) {
    return jsonError(409, "conflict", "Complete the toss setup before scoring.");
  }
  // Retry of a tap whose first response was lost: the rally is already
  // recorded under this key — replay the current state, never double-count.
  if (parsedKey.key !== null && (await hasClientKey(env, match.id, parsedKey.key))) {
    return jsonOk({ scoring: serializeScoring(match, replayed) });
  }
  if (replayed.state.complete) {
    return jsonError(409, "conflict", "The game is already complete.");
  }
  const seq = await nextSeq(env, match.id);
  try {
    await env.DB.prepare(
      "INSERT INTO match_rally_events (match_id, seq, type, winner_team, client_key, created_at) VALUES (?, ?, 'rally', ?, ?, ?)",
    )
      .bind(match.id, seq, winnerTeam, parsedKey.key, new Date().toISOString())
      .run();
  } catch (error) {
    if (isUniqueError(error)) {
      if (parsedKey.key !== null && (await hasClientKey(env, match.id, parsedKey.key))) {
        const fresh = await replayMatchScoring(env, match);
        return jsonOk({ scoring: serializeScoring(match, fresh) });
      }
      return jsonError(409, "conflict", "Rally was just recorded. Refresh and try again.");
    }
    console.error("match_rally_failed");
    return jsonError(500, "internal_error", "Could not record the rally.");
  }
  const fresh = await replayMatchScoring(env, match);
  return jsonOk({ scoring: serializeScoring(match, fresh) });
};

export const onRequestPostMatchUndo: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const matchOrError = await loadMatchOr404(env, params);
  if (matchOrError instanceof Response) return matchOrError;
  const match = matchOrError;
  const forbidden = await requireMatchReferee(request, env, match);
  if (forbidden) return forbidden;
  if (match.status !== "started") {
    return jsonError(409, "conflict", "Match is not in progress.");
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const parsedKey = parseClientKey((body as { clientKey?: unknown } | null)?.clientKey);
  if (parsedKey instanceof Response) return parsedKey;
  const replayed = await replayMatchScoring(env, match);
  if (!replayed) {
    return jsonError(409, "conflict", "Complete the toss setup before scoring.");
  }
  if (parsedKey.key !== null && (await hasClientKey(env, match.id, parsedKey.key))) {
    return jsonOk({ scoring: serializeScoring(match, replayed) });
  }
  if (replayed.rallyCount === 0) {
    return jsonError(409, "conflict", "There is no rally to undo.");
  }
  const seq = await nextSeq(env, match.id);
  try {
    await env.DB.prepare(
      "INSERT INTO match_rally_events (match_id, seq, type, winner_team, client_key, created_at) VALUES (?, ?, 'undo', NULL, ?, ?)",
    )
      .bind(match.id, seq, parsedKey.key, new Date().toISOString())
      .run();
  } catch (error) {
    if (isUniqueError(error)) {
      if (parsedKey.key !== null && (await hasClientKey(env, match.id, parsedKey.key))) {
        const fresh = await replayMatchScoring(env, match);
        return jsonOk({ scoring: serializeScoring(match, fresh) });
      }
      return jsonError(409, "conflict", "Undo was just recorded. Refresh and try again.");
    }
    console.error("match_undo_failed");
    return jsonError(500, "internal_error", "Could not undo the rally.");
  }
  const fresh = await replayMatchScoring(env, match);
  return jsonOk({ scoring: serializeScoring(match, fresh) });
};
