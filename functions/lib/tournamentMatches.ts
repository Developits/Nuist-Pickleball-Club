import {
  CATEGORY_FORMAT,
  type Category,
} from "../../src/lib/category.ts";
import { assignReferees } from "../../src/lib/refereeAssignment.ts";
import {
  computeSchedule,
  tournamentDayStartMs,
} from "../../src/lib/scheduler.ts";
import {
  applyRallyWithAdvance,
  replayRallyWinners,
  serveInfo,
  type MatchScoringState,
  type ScoringTeam,
} from "../../src/lib/scoring.ts";
import {
  requireAuthenticatedUser,
  type AuthGuardEnv,
} from "./authGuard.ts";
import { createNotifications } from "./notifications.ts";
import { streamEvents } from "./sse.ts";
import {
  getTournamentDetail,
  loadTournament,
  parsePositiveIntParam,
  type TournamentDetail,
  type TournamentFixtureSummary,
  type TournamentRow,
} from "./tournaments.ts";

interface FixtureRow {
  id: number;
  tournament_id: number;
  category: string;
  round_no: number;
  round_label: string;
  position: number;
  is_third_place: number;
  format: string;
  team1_source_fixture_id: number | null;
  team1_source_outcome: string | null;
  team2_source_fixture_id: number | null;
  team2_source_outcome: string | null;
  court: number | null;
  estimated_start: string | null;
  slot_minutes: number | null;
  status: string;
  referee_id: number | null;
  first_serving_team: number | null;
  winner_team: number | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

const FIXTURE_COLUMNS =
  "id, tournament_id, category, round_no, round_label, position, is_third_place, format, " +
  "team1_source_fixture_id, team1_source_outcome, team2_source_fixture_id, team2_source_outcome, " +
  "court, estimated_start, slot_minutes, status, referee_id, first_serving_team, winner_team, started_at, completed_at, created_at, updated_at";

interface ParticipantRow {
  userId: number;
  team: number;
}

interface RallyEventRow {
  seq: number;
  kind: string;
  rally_winner_team: number | null;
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

export async function loadFixture(
  env: { DB: D1Database },
  id: number,
): Promise<FixtureRow | null> {
  return env.DB.prepare(`SELECT ${FIXTURE_COLUMNS} FROM fixtures WHERE id = ?`)
    .bind(id)
    .first<FixtureRow>();
}

async function loadAllFixtures(
  env: { DB: D1Database },
  tournamentId: number,
): Promise<FixtureRow[]> {
  return (
    await env.DB.prepare(
      `SELECT ${FIXTURE_COLUMNS} FROM fixtures WHERE tournament_id = ? ORDER BY round_no ASC, position ASC, is_third_place ASC`,
    )
      .bind(tournamentId)
      .all<FixtureRow>()
  ).results;
}

async function loadParticipants(
  env: { DB: D1Database },
  fixtureId: number,
): Promise<ParticipantRow[]> {
  return (
    await env.DB.prepare(
      "SELECT user_id AS userId, team FROM fixture_participants WHERE fixture_id = ? ORDER BY team ASC, rowid ASC",
    )
      .bind(fixtureId)
      .all<ParticipantRow>()
  ).results;
}

function teamIds(participants: ParticipantRow[], team: number): number[] {
  return participants.filter((p) => p.team === team).map((p) => p.userId);
}

function expectedTeamSize(category: string): number {
  return CATEGORY_FORMAT[category as Category] === "singles" ? 1 : 2;
}

async function loadRallyEvents(
  env: { DB: D1Database },
  fixtureId: number,
): Promise<RallyEventRow[]> {
  return (
    await env.DB.prepare(
      "SELECT seq, kind, rally_winner_team FROM rally_events WHERE fixture_id = ? ORDER BY seq ASC",
    )
      .bind(fixtureId)
      .all<RallyEventRow>()
  ).results;
}

export function effectiveRallyWinners(
  events: readonly RallyEventRow[],
): ScoringTeam[] {
  const winners: ScoringTeam[] = [];
  for (const event of events) {
    if (event.kind === "undo") {
      winners.pop();
    } else if (event.rally_winner_team === 1 || event.rally_winner_team === 2) {
      winners.push(event.rally_winner_team);
    }
  }
  return winners;
}

/** Parse a stored rally-event snapshot; null when absent/malformed. */
export function parseSnapshot(raw: string | null | undefined): MatchScoringState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as MatchScoringState;
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !Array.isArray(parsed.games) ||
      typeof parsed.currentGameIndex !== "number" ||
      !Array.isArray(parsed.gamesWon)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function loadLatestSnapshot(
  env: { DB: D1Database },
  fixtureId: number,
): Promise<MatchScoringState | null> {
  const row = await env.DB.prepare(
    "SELECT snapshot FROM rally_events WHERE fixture_id = ? ORDER BY seq DESC LIMIT 1",
  )
    .bind(fixtureId)
    .first<{ snapshot: string }>();
  return parseSnapshot(row?.snapshot);
}

/** Latest stored snapshot per fixture in one query (live-build fast path). */
async function loadLatestSnapshots(
  env: { DB: D1Database },
  fixtureIds: number[],
): Promise<Map<number, MatchScoringState>> {
  const out = new Map<number, MatchScoringState>();
  if (fixtureIds.length === 0) return out;
  const placeholders = fixtureIds.map(() => "?").join(", ");
  const rows = (
    await env.DB.prepare(
      "SELECT re.fixture_id AS fixtureId, re.snapshot FROM rally_events re " +
        `JOIN (SELECT fixture_id, MAX(seq) AS maxSeq FROM rally_events WHERE fixture_id IN (${placeholders}) GROUP BY fixture_id) latest ` +
        "ON latest.fixture_id = re.fixture_id AND latest.maxSeq = re.seq",
    )
      .bind(...fixtureIds)
      .all<{ fixtureId: number; snapshot: string }>()
  ).results;
  const wanted = new Set(fixtureIds);
  for (const row of rows) {
    if (!wanted.has(row.fixtureId)) continue;
    const state = parseSnapshot(row.snapshot);
    if (state) out.set(row.fixtureId, state);
  }
  return out;
}

export async function reconstructState(
  env: { DB: D1Database },
  fixture: FixtureRow,
  participants: ParticipantRow[],
): Promise<MatchScoringState | null> {
  if (fixture.first_serving_team === null) {
    return null;
  }
  // Fast path: the latest rally event stores the full state after it was
  // applied (rally and undo alike), so reconstruction is O(1) instead of
  // replaying every rally since the start of the match.
  const snapshot = await loadLatestSnapshot(env, fixture.id);
  if (snapshot) return snapshot;
  const events = await loadRallyEvents(env, fixture.id);
  return replayRallyWinners(
    {
      format: CATEGORY_FORMAT[fixture.category as Category],
      team1UserIds: teamIds(participants, 1),
      team2UserIds: teamIds(participants, 2),
      bestOfThree: fixture.format === "best_of_3",
      firstServingTeam: fixture.first_serving_team as ScoringTeam,
    },
    effectiveRallyWinners(events),
  );
}

export interface FixtureLive extends TournamentFixtureSummary {
  state: MatchScoringState | null;
  games: {
    game_no: number;
    team1_score: number;
    team2_score: number;
    winner_team: number | null;
  }[];
  serving: ReturnType<typeof serveInfo> | null;
}

export async function buildFixtureLive(
  env: { DB: D1Database },
  base: TournamentFixtureSummary,
  fixture: FixtureRow,
): Promise<FixtureLive> {
  const participants = await loadParticipants(env, fixture.id);
  const state = await reconstructState(env, fixture, participants);
  return {
    ...base,
    state,
    games: state
      ? state.games.map((g, i) => ({
          game_no: i + 1,
          team1_score: g.scores[0],
          team2_score: g.scores[1],
          winner_team: g.winner,
        }))
      : [],
    serving: state ? serveInfo(state) : null,
  };
}

async function nextSeq(env: { DB: D1Database }, fixtureId: number): Promise<number> {
  const row = await env.DB.prepare(
    "SELECT COALESCE(MAX(seq), 0) AS n FROM rally_events WHERE fixture_id = ?",
  )
    .bind(fixtureId)
    .first<{ n: number }>();
  return (row?.n ?? 0) + 1;
}

// ---------------------------------------------------------------------------
// Finalization, advancement propagation, rescheduling (T-703)
// ---------------------------------------------------------------------------

type FinishStatus = "completed" | "walkover" | "double_walkover";

async function completeFixture(
  env: { DB: D1Database },
  fixture: FixtureRow,
  status: FinishStatus,
  winnerTeam: ScoringTeam | null,
  nowIso: string,
  extraStatements: D1PreparedStatement[] = [],
): Promise<void> {
  await env.DB.batch([
    env.DB.prepare(
      "UPDATE fixtures SET status = ?, winner_team = ?, completed_at = ?, updated_at = ? WHERE id = ?",
    ).bind(status, winnerTeam, nowIso, nowIso, fixture.id),
    ...extraStatements,
  ]);
  await propagateOutcome(env, fixture, winnerTeam, nowIso);
}

async function slotState(
  env: { DB: D1Database },
  fixture: FixtureRow,
  team: 1 | 2,
  participants: ParticipantRow[],
): Promise<{ resolved: boolean; foreclosed: boolean }> {
  const expected = expectedTeamSize(fixture.category);
  const present = teamIds(participants, team).length === expected;
  const sourceId =
    team === 1 ? fixture.team1_source_fixture_id : fixture.team2_source_fixture_id;
  if (sourceId === null) {
    return { resolved: present, foreclosed: false };
  }
  const source = await loadFixture(env, sourceId);
  if (!source || !["completed", "walkover", "double_walkover"].includes(source.status)) {
    return { resolved: false, foreclosed: false };
  }
  return { resolved: true, foreclosed: !present };
}

async function evaluateTarget(
  env: { DB: D1Database },
  target: FixtureRow,
  nowIso: string,
): Promise<void> {
  const participants = await loadParticipants(env, target.id);
  const s1 = await slotState(env, target, 1, participants);
  const s2 = await slotState(env, target, 2, participants);
  if (!s1.resolved || !s2.resolved) {
    return;
  }
  const present1 = !s1.foreclosed;
  const present2 = !s2.foreclosed;
  if (present1 && present2) {
    return; // ready to play
  }
  if (present1 && !present2) {
    await completeFixture(env, target, "walkover", 1, nowIso);
  } else if (present2 && !present1) {
    await completeFixture(env, target, "walkover", 2, nowIso);
  } else {
    await completeFixture(env, target, "double_walkover", null, nowIso);
  }
}

async function propagateOutcome(
  env: { DB: D1Database },
  source: FixtureRow,
  winnerTeam: ScoringTeam | null,
  nowIso: string,
): Promise<void> {
  const sourceParticipants = await loadParticipants(env, source.id);
  const winnerIds = winnerTeam ? teamIds(sourceParticipants, winnerTeam) : [];
  const loserIds = winnerTeam
    ? teamIds(sourceParticipants, winnerTeam === 1 ? 2 : 1)
    : [];

  const targets = (
    await env.DB.prepare(
      `SELECT ${FIXTURE_COLUMNS} FROM fixtures WHERE tournament_id = ? ` +
        "AND (team1_source_fixture_id = ? OR team2_source_fixture_id = ?)",
    )
      .bind(source.tournament_id, source.id, source.id)
      .all<FixtureRow>()
  ).results;

  for (const target of targets) {
    const isTeam1 = target.team1_source_fixture_id === source.id;
    const team = (isTeam1 ? 1 : 2) as 1 | 2;
    const outcome = isTeam1 ? target.team1_source_outcome : target.team2_source_outcome;
    const ids = outcome === "loser" ? loserIds : winnerIds;
    if (ids.length > 0) {
      await env.DB.batch(
        ids.map((userId) =>
          env.DB.prepare(
            "INSERT OR IGNORE INTO fixture_participants (fixture_id, user_id, team, created_at) VALUES (?, ?, ?, ?)",
          ).bind(target.id, userId, team, nowIso),
        ),
      );
    }
    await evaluateTarget(env, target, nowIso);
  }
}

async function rescheduleAndReassign(
  env: { DB: D1Database },
  tournamentId: number,
  actorId: number | null,
): Promise<void> {
  const tournament = await loadTournament(env, tournamentId);
  if (!tournament) return;
  const fixtures = await loadAllFixtures(env, tournamentId);
  const scheduled = fixtures.filter((f) => f.status === "scheduled");
  if (scheduled.length === 0) return;

  const startMs = tournamentDayStartMs(tournament.starts_on);
  const completedEndMs = new Map<number, number>();
  const courtAvailable = Array.from(
    { length: tournament.courts_count },
    () => startMs,
  );
  for (const f of fixtures) {
    if (f.status !== "scheduled" && f.estimated_start && f.slot_minutes) {
      const end = f.completed_at
        ? Date.parse(f.completed_at)
        : Date.parse(f.estimated_start) + f.slot_minutes * 60000;
      completedEndMs.set(f.id, end);
      if (f.court !== null && f.court >= 1 && f.court <= courtAvailable.length) {
        courtAvailable[f.court - 1] = Math.max(courtAvailable[f.court - 1], end);
      }
    }
  }

  const computed = computeSchedule(
    scheduled.map((f) => ({
      id: f.id,
      roundNo: f.round_no,
      position: f.position,
      isThirdPlace: f.is_third_place === 1,
      format: f.format as "one_game" | "best_of_3",
      sourceFixtureIds: [f.team1_source_fixture_id, f.team2_source_fixture_id].filter(
        (id): id is number => id !== null,
      ),
    })),
    {
      courtsCount: tournament.courts_count,
      startTimeMs: startMs,
      oneGameMs: tournament.one_game_minutes * 60000,
      bestOfThreeMs: tournament.best_of_3_minutes * 60000,
      changeoverMs: tournament.changeover_minutes * 60000,
      completedEndMs,
      courtAvailableMs: courtAvailable,
    },
  );
  const byId = new Map(computed.map((s) => [s.fixtureId, s]));

  const participantsByFixture = new Map<number, ParticipantRow[]>();
  for (const f of scheduled) {
    participantsByFixture.set(f.id, await loadParticipants(env, f.id));
  }
  const rosterRows = (
    await env.DB.prepare(
      "SELECT user_id FROM referee_roster WHERE tournament_id = ? ORDER BY id ASC",
    )
      .bind(tournamentId)
      .all<{ user_id: number }>()
  ).results;
  const rosterIds = rosterRows.map((r) => r.user_id);

  // Keep existing assignments that are still valid under the new schedule.
  const kept = new Map<number, number>();
  const keptIntervals: { refereeId: number; startMs: number; endMs: number }[] = [];
  const sortedScheduled = [...scheduled].sort(
    (a, b) =>
      (byId.get(a.id)?.estimatedStartMs ?? 0) - (byId.get(b.id)?.estimatedStartMs ?? 0),
  );
  for (const fixture of sortedScheduled) {
    const refereeId = fixture.referee_id;
    if (refereeId === null || !rosterIds.includes(refereeId)) continue;
    const mine = participantsByFixture.get(fixture.id) ?? [];
    if (mine.some((p) => p.userId === refereeId)) continue;
    const s = byId.get(fixture.id)!;
    const overlapsKept = keptIntervals.some(
      (k) => k.refereeId === refereeId && s.estimatedStartMs < k.endMs && k.startMs < s.endMs,
    );
    if (overlapsKept) continue;
    kept.set(fixture.id, refereeId);
    keptIntervals.push({ refereeId, startMs: s.estimatedStartMs, endMs: s.endMs });
  }

  const assignments = assignReferees(
    sortedScheduled.map((f) => {
      const s = byId.get(f.id)!;
      return {
        id: f.id,
        estimatedStartMs: s.estimatedStartMs,
        endMs: s.endMs,
        court: s.court,
        participantUserIds: (participantsByFixture.get(f.id) ?? []).map(
          (p) => p.userId,
        ),
      };
    }),
    rosterIds,
    kept,
  );

  const nowIso = new Date().toISOString();
  const statements: D1PreparedStatement[] = [];
  for (const fixture of scheduled) {
    const s = byId.get(fixture.id)!;
    const refereeId = assignments.get(fixture.id) ?? null;
    statements.push(
      env.DB.prepare(
        "UPDATE fixtures SET court = ?, estimated_start = ?, slot_minutes = ?, referee_id = ?, updated_at = ? WHERE id = ?",
      ).bind(
        s.court,
        new Date(s.estimatedStartMs).toISOString(),
        s.slotMinutes,
        refereeId,
        nowIso,
        fixture.id,
      ),
    );
    if (refereeId !== null && refereeId !== fixture.referee_id) {
      statements.push(
        env.DB.prepare(
          "INSERT INTO referee_assignments (fixture_id, referee_id, source, assigned_by, created_at) VALUES (?, ?, 'system', ?, ?)",
        ).bind(fixture.id, refereeId, actorId, nowIso),
      );
    }
  }
  if (statements.length > 0) {
    await env.DB.batch(statements);
  }
}

async function maybeCompleteTournament(
  env: { DB: D1Database },
  tournamentId: number,
): Promise<void> {
  const tournament = await loadTournament(env, tournamentId);
  if (!tournament || (tournament.status !== "published" && tournament.status !== "live")) {
    return;
  }
  const categoryRows = (
    await env.DB.prepare(
      "SELECT category, enabled FROM tournament_categories WHERE tournament_id = ? AND enabled = 1",
    )
      .bind(tournamentId)
      .all<{ category: string; enabled: number }>()
  ).results;
  const fixtures = await loadAllFixtures(env, tournamentId);

  for (const { category } of categoryRows) {
    const entryCount = (
      await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM tournament_entries WHERE tournament_id = ? AND category = ?",
      )
        .bind(tournamentId, category)
        .first<{ n: number }>()
    )?.n ?? 0;
    if (entryCount <= 1) continue;
    const regular = fixtures.filter(
      (f) => f.category === category && f.is_third_place === 0,
    );
    const maxRound = Math.max(...regular.map((f) => f.round_no), 0);
    const final = regular.find((f) => f.round_no === maxRound);
    if (!final) return;
    const finalDone = ["completed", "walkover"].includes(final.status) && final.winner_team !== null;
    const third = fixtures.find(
      (f) => f.category === category && f.is_third_place === 1,
    );
    const thirdDone =
      !third || ["completed", "walkover", "double_walkover"].includes(third.status);
    if (!finalDone || !thirdDone) return;
  }

  await env.DB.prepare(
    "UPDATE tournaments SET status = 'completed', updated_at = ? WHERE id = ?",
  )
    .bind(new Date().toISOString(), tournamentId)
    .run();
}

async function housekeeping(
  env: { DB: D1Database },
  tournamentId: number,
  actorId: number,
): Promise<void> {
  await rescheduleAndReassign(env, tournamentId, actorId);
  await maybeCompleteTournament(env, tournamentId);
}

// ---------------------------------------------------------------------------
// Live fixture payload + handlers
// ---------------------------------------------------------------------------

async function livePayload(
  env: { DB: D1Database },
  fixture: FixtureRow,
): Promise<Record<string, unknown>> {
  const participants = await loadParticipants(env, fixture.id);
  const state = await reconstructState(env, fixture, participants);
  const summaries = new Map<number, { student_id: string; name: string }>();
  for (const p of participants) {
    const user = await env.DB.prepare(
      "SELECT student_id, name FROM users WHERE id = ?",
    )
      .bind(p.userId)
      .first<{ student_id: string; name: string }>();
    if (user) summaries.set(p.userId, user);
  }
  const toSummary = (team: number) =>
    participants
      .filter((p) => p.team === team)
      .map((p) => ({
        user_id: p.userId,
        student_id: summaries.get(p.userId)?.student_id ?? "",
        name: summaries.get(p.userId)?.name ?? "",
      }));

  return {
    fixture: {
      id: fixture.id,
      tournament_id: fixture.tournament_id,
      category: fixture.category,
      round_no: fixture.round_no,
      round_label: fixture.round_label,
      position: fixture.position,
      is_third_place: fixture.is_third_place === 1,
      format: fixture.format,
      status: fixture.status,
      court: fixture.court,
      estimated_start: fixture.estimated_start,
      slot_minutes: fixture.slot_minutes,
      winner_team: fixture.winner_team,
      referee_id: fixture.referee_id,
      first_serving_team: fixture.first_serving_team,
      team1: toSummary(1),
      team2: toSummary(2),
    },
    state,
    games: state
      ? state.games.map((g, i) => ({
          game_no: i + 1,
          team1_score: g.scores[0],
          team2_score: g.scores[1],
          winner_team: g.winner,
        }))
      : [],
    serving: state ? serveInfo(state) : null,
  };
}

async function loadFixtureOr404(
  env: { DB: D1Database },
  fixtureId: number,
): Promise<FixtureRow | Response> {
  const fixture = await loadFixture(env, fixtureId);
  if (!fixture) {
    return jsonError(404, "not_found", "Fixture not found.");
  }
  return fixture;
}

async function finishCompletedLiveFixture(
  env: { DB: D1Database },
  fixture: FixtureRow,
  state: MatchScoringState,
  nowIso: string,
): Promise<void> {
  await completeFixture(env, fixture, "completed", state.winner as ScoringTeam, nowIso);
  await housekeeping(env, fixture.tournament_id, fixture.referee_id ?? 0);
}

export const onRequestGetFixture: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const fixtureId = parsePositiveIntParam(params, "id");
  if (fixtureId === null) {
    return jsonError(404, "not_found", "Fixture not found.");
  }
  const loaded = await loadFixtureOr404(env, fixtureId);
  if (loaded instanceof Response) return loaded;
  const fixture = loaded;

  const participants = await loadParticipants(env, fixtureId);
  const involved =
    fixture.referee_id === guard.user.id ||
    guard.user.role === "supervisor" ||
    participants.some((p) => p.userId === guard.user.id);
  if (!involved) {
    return jsonError(403, "forbidden", "You are not part of this fixture.");
  }

  // Recovery: a crash between the final rally insert and finalization
  // leaves a live fixture whose reconstructed state is already complete.
  if (fixture.status === "live") {
    const state = await reconstructState(env, fixture, participants);
    if (state?.complete && state.winner !== null) {
      await finishCompletedLiveFixture(env, fixture, state, new Date().toISOString());
      const refreshed = (await loadFixture(env, fixtureId))!;
      return jsonOk(await livePayload(env, refreshed));
    }
  }
  return jsonOk(await livePayload(env, fixture));
};

export const onRequestStartFixture: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const fixtureId = parsePositiveIntParam(params, "id");
  if (fixtureId === null) {
    return jsonError(404, "not_found", "Fixture not found.");
  }
  const loaded = await loadFixtureOr404(env, fixtureId);
  if (loaded instanceof Response) return loaded;
  const fixture = loaded;

  if (fixture.referee_id !== guard.user.id) {
    return jsonError(403, "forbidden", "Only the assigned referee can start this match.");
  }
  if (fixture.status !== "scheduled") {
    return jsonError(409, "conflict", "Fixture cannot be started now.");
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
  const unexpected = Object.keys(fields).filter((k) => k !== "firstServingTeam");
  if (unexpected.length > 0) {
    return jsonError(
      400,
      "validation_error",
      `Unexpected field(s): ${unexpected.join(", ")}.`,
    );
  }
  const firstServingTeam = fields.firstServingTeam;
  if (firstServingTeam !== 1 && firstServingTeam !== 2) {
    return jsonError(
      400,
      "validation_error",
      "firstServingTeam must be 1 or 2.",
    );
  }

  const participants = await loadParticipants(env, fixtureId);
  const expected = expectedTeamSize(fixture.category);
  if (
    teamIds(participants, 1).length !== expected ||
    teamIds(participants, 2).length !== expected
  ) {
    return jsonError(409, "conflict", "Both teams are not yet decided for this fixture.");
  }

  const nowIso = new Date().toISOString();
  const tournament = await loadTournament(env, fixture.tournament_id);
  const statements: D1PreparedStatement[] = [
    env.DB.prepare(
      "UPDATE fixtures SET status = 'live', first_serving_team = ?, started_at = ?, updated_at = ? WHERE id = ?",
    ).bind(firstServingTeam, nowIso, nowIso, fixtureId),
  ];
  if (tournament?.status === "published") {
    statements.push(
      env.DB.prepare(
        "UPDATE tournaments SET status = 'live', updated_at = ? WHERE id = ?",
      ).bind(nowIso, fixture.tournament_id),
    );
  }
  await env.DB.batch(statements);

  const refreshed = (await loadFixture(env, fixtureId))!;
  return jsonOk(await livePayload(env, refreshed), 201);
};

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
  fixtureId: number,
  key: string,
): Promise<boolean> {
  const row = await env.DB.prepare(
    "SELECT id FROM rally_events WHERE fixture_id = ? AND client_key = ?",
  )
    .bind(fixtureId, key)
    .first<{ id: number }>();
  return row !== null;
}

async function parseWinnerTeamBody(
  request: Request,
): Promise<{ winnerTeam: ScoringTeam; clientKey: string | null } | Response> {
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
  const unexpected = Object.keys(fields).filter(
    (k) => k !== "winnerTeam" && k !== "clientKey",
  );
  if (unexpected.length > 0) {
    return jsonError(
      400,
      "validation_error",
      `Unexpected field(s): ${unexpected.join(", ")}.`,
    );
  }
  if (fields.winnerTeam !== 1 && fields.winnerTeam !== 2) {
    return jsonError(400, "validation_error", "winnerTeam must be 1 or 2.");
  }
  const parsedKey = parseClientKey(fields.clientKey);
  if (parsedKey instanceof Response) return parsedKey;
  return { winnerTeam: fields.winnerTeam, clientKey: parsedKey.key };
}

export const onRequestRally: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const fixtureId = parsePositiveIntParam(params, "id");
  if (fixtureId === null) {
    return jsonError(404, "not_found", "Fixture not found.");
  }
  const loaded = await loadFixtureOr404(env, fixtureId);
  if (loaded instanceof Response) return loaded;
  const fixture = loaded;

  if (fixture.referee_id !== guard.user.id) {
    return jsonError(403, "forbidden", "Only the assigned referee can record rallies.");
  }
  if (fixture.status !== "live") {
    return jsonError(409, "conflict", "Fixture is not live.");
  }

  const parsed = await parseWinnerTeamBody(request);
  if (parsed instanceof Response) return parsed;

  const participants = await loadParticipants(env, fixtureId);
  // Retry of a tap whose first response was lost: already recorded under
  // this key — return the current payload, never double-count.
  if (parsed.clientKey !== null && (await hasClientKey(env, fixtureId, parsed.clientKey))) {
    return jsonOk(await livePayload(env, fixture));
  }
  const before = await reconstructState(env, fixture, participants);
  if (!before) {
    return jsonError(409, "conflict", "Fixture has not been started.");
  }
  if (before.complete && before.winner !== null) {
    await finishCompletedLiveFixture(env, fixture, before, new Date().toISOString());
    return jsonError(409, "conflict", "Match is complete.");
  }

  let nextState: MatchScoringState;
  try {
    nextState = applyRallyWithAdvance(before, parsed.winnerTeam);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid rally.";
    return jsonError(409, "conflict", message);
  }

  const seq = await nextSeq(env, fixtureId);
  const nowIso = new Date().toISOString();
  try {
    await env.DB.prepare(
      "INSERT INTO rally_events (fixture_id, game_no, seq, kind, rally_winner_team, snapshot, client_key, created_at) VALUES (?, ?, ?, 'rally', ?, ?, ?, ?)",
    )
      .bind(
        fixtureId,
        nextState.currentGameIndex + 1,
        seq,
        parsed.winnerTeam,
        JSON.stringify(nextState),
        parsed.clientKey,
        nowIso,
      )
      .run();
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("UNIQUE")) {
      if (
        parsed.clientKey !== null &&
        (await hasClientKey(env, fixtureId, parsed.clientKey))
      ) {
        const refreshed = (await loadFixture(env, fixtureId))!;
        return jsonOk(await livePayload(env, refreshed));
      }
      return jsonError(409, "conflict", "Rally was just recorded. Refresh and try again.");
    }
    throw error;
  }

  if (nextState.complete && nextState.winner !== null) {
    await finishCompletedLiveFixture(env, fixture, nextState, nowIso);
    const refreshed = (await loadFixture(env, fixtureId))!;
    await createNotifications(
      env,
      participants.map((p) => p.userId),
      "match_result",
      { tournamentId: fixture.tournament_id, fixtureId, category: fixture.category },
    );
    return jsonOk(await livePayload(env, refreshed));
  }

  const refreshed = (await loadFixture(env, fixtureId))!;
  return jsonOk(await livePayload(env, refreshed));
};

export const onRequestUndoRally: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const fixtureId = parsePositiveIntParam(params, "id");
  if (fixtureId === null) {
    return jsonError(404, "not_found", "Fixture not found.");
  }
  const loaded = await loadFixtureOr404(env, fixtureId);
  if (loaded instanceof Response) return loaded;
  const fixture = loaded;

  if (fixture.referee_id !== guard.user.id) {
    return jsonError(403, "forbidden", "Only the assigned referee can undo rallies.");
  }
  if (fixture.status !== "live") {
    return jsonError(409, "conflict", "Fixture is not live.");
  }

  let undoBody: unknown;
  try {
    undoBody = await request.json();
  } catch {
    undoBody = null;
  }
  const parsedUndoKey = parseClientKey(
    (undoBody as { clientKey?: unknown } | null)?.clientKey,
  );
  if (parsedUndoKey instanceof Response) return parsedUndoKey;

  // Retry of an undo whose first response was lost: already recorded.
  if (
    parsedUndoKey.key !== null &&
    (await hasClientKey(env, fixtureId, parsedUndoKey.key))
  ) {
    return jsonOk(await livePayload(env, fixture));
  }

  const participants = await loadParticipants(env, fixtureId);
  const before = await reconstructState(env, fixture, participants);
  if (!before) {
    return jsonError(409, "conflict", "Fixture has not been started.");
  }
  if (before.complete) {
    return jsonError(409, "conflict", "Match is complete.");
  }

  const events = await loadRallyEvents(env, fixtureId);
  const effective = effectiveRallyWinners(events);
  if (effective.length === 0) {
    return jsonError(409, "conflict", "Nothing to undo.");
  }
  const recomputed = replayRallyWinners(
    {
      format: CATEGORY_FORMAT[fixture.category as Category],
      team1UserIds: teamIds(participants, 1),
      team2UserIds: teamIds(participants, 2),
      bestOfThree: fixture.format === "best_of_3",
      firstServingTeam: fixture.first_serving_team as ScoringTeam,
    },
    effective.slice(0, -1),
  );

  const seq = await nextSeq(env, fixtureId);
  try {
    await env.DB.prepare(
      "INSERT INTO rally_events (fixture_id, game_no, seq, kind, rally_winner_team, snapshot, client_key, created_at) VALUES (?, ?, ?, 'undo', NULL, ?, ?, ?)",
    )
      .bind(
        fixtureId,
        before.currentGameIndex + 1,
        seq,
        JSON.stringify(recomputed),
        parsedUndoKey.key,
        new Date().toISOString(),
      )
      .run();
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("UNIQUE")) {
      if (
        parsedUndoKey.key !== null &&
        (await hasClientKey(env, fixtureId, parsedUndoKey.key))
      ) {
        const refreshed = (await loadFixture(env, fixtureId))!;
        return jsonOk(await livePayload(env, refreshed));
      }
      return jsonError(409, "conflict", "Undo was just recorded. Refresh and try again.");
    }
    throw error;
  }

  const refreshed = (await loadFixture(env, fixtureId))!;
  return jsonOk(await livePayload(env, refreshed));
};

export const onRequestWalkover: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const fixtureId = parsePositiveIntParam(params, "id");
  if (fixtureId === null) {
    return jsonError(404, "not_found", "Fixture not found.");
  }
  const loaded = await loadFixtureOr404(env, fixtureId);
  if (loaded instanceof Response) return loaded;
  const fixture = loaded;

  if (fixture.referee_id !== guard.user.id) {
    return jsonError(403, "forbidden", "Only the assigned referee can declare a walkover.");
  }
  if (fixture.status !== "scheduled" && fixture.status !== "live") {
    return jsonError(409, "conflict", "Fixture cannot be walked over now.");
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
  const unexpected = Object.keys(fields).filter(
    (k) => k !== "winnerTeam" && k !== "doubleWalkover",
  );
  if (unexpected.length > 0) {
    return jsonError(
      400,
      "validation_error",
      `Unexpected field(s): ${unexpected.join(", ")}.`,
    );
  }
  const isDouble = fields.doubleWalkover === true;
  const hasWinner = fields.winnerTeam !== undefined;
  if (fields.doubleWalkover !== undefined && typeof fields.doubleWalkover !== "boolean") {
    return jsonError(400, "validation_error", "doubleWalkover must be a boolean.");
  }
  if (isDouble === hasWinner) {
    return jsonError(
      400,
      "validation_error",
      "Provide exactly one of winnerTeam or doubleWalkover:true.",
    );
  }
  if (hasWinner && fields.winnerTeam !== 1 && fields.winnerTeam !== 2) {
    return jsonError(400, "validation_error", "winnerTeam must be 1 or 2.");
  }

  const nowIso = new Date().toISOString();
  const status: FinishStatus = isDouble ? "double_walkover" : "walkover";
  const winnerTeam = isDouble ? null : (fields.winnerTeam as ScoringTeam);
  const auditAction = isDouble ? "fixture.double_walkover" : "fixture.walkover";

  await completeFixture(env, fixture, status, winnerTeam, nowIso, [
    env.DB.prepare(
      "INSERT INTO audit_log (actor_id, actor_student_id, action, target_id, target_student_id, reason) VALUES (?, ?, ?, ?, ?, NULL)",
    ).bind(guard.user.id, guard.user.student_id, auditAction, fixtureId, `match:${fixtureId}`),
  ]);
  await housekeeping(env, fixture.tournament_id, guard.user.id);

  const participants = await loadParticipants(env, fixtureId);
  const recipients = new Set(participants.map((p) => p.userId));
  if (isDouble) {
    const supervisors = (
      await env.DB.prepare(
        "SELECT id FROM users WHERE role = 'supervisor' AND status = 'active'",
      ).all<{ id: number }>()
    ).results;
    for (const s of supervisors) recipients.add(s.id);
  }
  recipients.delete(guard.user.id);
  await createNotifications(env, [...recipients], auditAction, {
    tournamentId: fixture.tournament_id,
    fixtureId,
    category: fixture.category,
  });

  const refreshed = (await loadFixture(env, fixtureId))!;
  return jsonOk(await livePayload(env, refreshed));
};

// ---------------------------------------------------------------------------
// Public live broadcast data (T-704) — same shape as tournament detail
// with per-fixture scoring state/games/serving enriched.
// ---------------------------------------------------------------------------

export async function buildTournamentLiveData(
  env: { DB: D1Database },
  tournament: TournamentRow,
  viewerId: number | null,
): Promise<TournamentDetail & { fixtures: unknown[] }> {
  const tournamentId = tournament.id;
  const detail: TournamentDetail = await getTournamentDetail(
    env,
    tournament,
    viewerId,
  );
  const fixtureRows = await loadAllFixtures(env, tournamentId);
  const rowById = new Map(fixtureRows.map((f) => [f.id, f]));
  // One batched latest-snapshot query for every started fixture, instead of
  // per-fixture participant + rally-event loads. Participant ids for the
  // (rare) replay fallback come from the detail payload already loaded.
  const startedIds = fixtureRows
    .filter((f) => f.first_serving_team !== null)
    .map((f) => f.id);
  const snapshots = await loadLatestSnapshots(env, startedIds);
  const liveFixtures = [];
  for (const base of detail.fixtures) {
    const row = rowById.get(base.id);
    if (!row) continue;
    const fromSnapshot = snapshots.get(row.id) ?? null;
    const state =
      fromSnapshot ??
      (await reconstructState(
        env,
        row,
        [
          ...base.team1.map((p) => ({ userId: p.user_id, team: 1 })),
          ...base.team2.map((p) => ({ userId: p.user_id, team: 2 })),
        ],
      ));
    liveFixtures.push({
      ...base,
      state,
      games: state
        ? state.games.map((g, i) => ({
            game_no: i + 1,
            team1_score: g.scores[0],
            team2_score: g.scores[1],
            winner_team: g.winner,
          }))
        : [],
      serving: state ? serveInfo(state) : null,
    });
  }
  return { ...detail, fixtures: liveFixtures };
}

export const onRequestTournamentLive: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const tournamentId = parsePositiveIntParam(params, "id");
  if (tournamentId === null) {
    return jsonError(404, "not_found", "Tournament not found.");
  }
  const tournament = await loadTournament(env, tournamentId);
  if (!tournament || tournament.status === "draft") {
    return jsonError(404, "not_found", "Tournament not found.");
  }

  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }

  return jsonOk(await buildTournamentLiveData(env, tournament, guard.user.id));
};

/**
 * Cheap change stamp for the live payload: one aggregate query covering
 * tournament/fixture timestamps, rally-event and participant growth, and
 * entries. SSE ticks compare this first and skip the full rebuild when
 * nothing changed.
 */
export async function tournamentLiveVersion(
  env: { DB: D1Database },
  tournamentId: number,
): Promise<string> {
  const row = await env.DB.prepare(
    "SELECT " +
      "(SELECT updated_at FROM tournaments WHERE id = ?) AS t, " +
      "(SELECT COALESCE(MAX(updated_at), '') FROM fixtures WHERE tournament_id = ?) AS f, " +
      "(SELECT COALESCE(MAX(re.id), 0) FROM rally_events re JOIN fixtures fx ON fx.id = re.fixture_id WHERE fx.tournament_id = ?) AS r, " +
      "(SELECT COALESCE(MAX(fp.id), 0) FROM fixture_participants fp JOIN fixtures fx ON fx.id = fp.fixture_id WHERE fx.tournament_id = ?) AS p, " +
      "(SELECT COALESCE(MAX(id), 0) FROM tournament_entries WHERE tournament_id = ?) AS e",
  )
    .bind(tournamentId, tournamentId, tournamentId, tournamentId, tournamentId)
    .first<Record<string, unknown>>();
  return JSON.stringify(row ?? {});
}

/** Public SSE broadcast feed for one tournament (T-803). */
export const onRequestTournamentLiveEvents: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const viewerId = guard.user.id;
  const tournamentId = parsePositiveIntParam(params, "id");
  if (tournamentId === null) {
    return jsonError(404, "not_found", "Tournament not found.");
  }
  const tournament = await loadTournament(env, tournamentId);
  if (!tournament || tournament.status === "draft") {
    return jsonError(404, "not_found", "Tournament not found.");
  }

  // Cache the last built payload per stream and rebuild only when the
  // cheap version stamp moves; idle ticks cost one aggregate query.
  let cachedVersion = "";
  let cachedSnapshot = "";
  return streamEvents(async () => {
    const version = await tournamentLiveVersion(env, tournamentId);
    if (cachedSnapshot !== "" && version === cachedVersion) {
      return cachedSnapshot;
    }
    const fresh = (await loadTournament(env, tournamentId)) ?? tournament;
    cachedSnapshot = JSON.stringify(
      await buildTournamentLiveData(env, fresh, viewerId),
    );
    cachedVersion = version;
    return cachedSnapshot;
  });
};
