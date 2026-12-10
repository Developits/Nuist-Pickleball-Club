import { CATEGORIES, type Category } from "../../src/lib/category.ts";
import {
  generateBracketFixtures,
  mulberry32,
  shuffleWithRng,
  type BracketFixtureDescriptor,
} from "../../src/lib/bracket.ts";
import { assignReferees } from "../../src/lib/refereeAssignment.ts";
import { computeSchedule, tournamentDayStartMs } from "../../src/lib/scheduler.ts";
import { isValidStudentId } from "../../src/lib/studentId.ts";
import {
  requireSupervisor,
  type AuthGuardEnv,
} from "./authGuard.ts";
import { createNotifications } from "./notifications.ts";
import {
  getTournamentDetail,
  loadTournament,
  parsePositiveIntParam,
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
  started_at: string | null;
}

interface UserSummary {
  id: number;
  student_id: string;
  name: string;
  gender: string;
  role: string;
  status: string;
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

async function parseJsonBody(request: Request): Promise<unknown | Response> {
  try {
    return await request.json();
  } catch {
    return jsonError(400, "validation_error", "Request body must be valid JSON.");
  }
}

async function loadFixtures(
  env: { DB: D1Database },
  tournamentId: number,
): Promise<FixtureRow[]> {
  return (
    await env.DB.prepare(
      "SELECT id, tournament_id, category, round_no, round_label, position, is_third_place, format, " +
        "team1_source_fixture_id, team1_source_outcome, team2_source_fixture_id, team2_source_outcome, " +
        "court, estimated_start, slot_minutes, status, referee_id, started_at " +
        "FROM fixtures WHERE tournament_id = ? ORDER BY round_no ASC, position ASC, is_third_place ASC",
    )
      .bind(tournamentId)
      .all<FixtureRow>()
  ).results;
}

async function participantsByFixture(
  env: { DB: D1Database },
  tournamentId: number,
): Promise<Map<number, { 1: number[]; 2: number[] }>> {
  const rows = (
    await env.DB.prepare(
      "SELECT fp.fixture_id, fp.user_id, fp.team FROM fixture_participants fp " +
        "JOIN fixtures f ON f.id = fp.fixture_id WHERE f.tournament_id = ? ORDER BY fp.fixture_id ASC, fp.team ASC, fp.rowid ASC",
    )
      .bind(tournamentId)
      .all<{ fixture_id: number; user_id: number; team: number }>()
  ).results;
  const map = new Map<number, { 1: number[]; 2: number[] }>();
  for (const row of rows) {
    const entry = map.get(row.fixture_id) ?? { 1: [], 2: [] };
    entry[row.team === 1 ? 1 : 2].push(row.user_id);
    map.set(row.fixture_id, entry);
  }
  return map;
}

async function rosterUsers(
  env: { DB: D1Database },
  tournamentId: number,
): Promise<UserSummary[]> {
  return (
    await env.DB.prepare(
      "SELECT u.id, u.student_id, u.name, u.gender, u.role, u.status " +
        "FROM referee_roster r JOIN users u ON u.id = r.user_id WHERE r.tournament_id = ? ORDER BY r.id ASC",
    )
      .bind(tournamentId)
      .all<UserSummary>()
  ).results;
}

async function insertAudit(
  env: { DB: D1Database },
  actorId: number,
  actorStudentId: string,
  action: string,
  targetId: number,
  targetStudentId: string,
  reason: string | null,
): Promise<void> {
  await env.DB.prepare(
    "INSERT INTO audit_log (actor_id, actor_student_id, action, target_id, target_student_id, reason) VALUES (?, ?, ?, ?, ?, ?)",
  )
    .bind(actorId, actorStudentId, action, targetId, targetStudentId, reason)
    .run();
}

function deleteFixturesStatements(
  env: { DB: D1Database },
  tournamentId: number,
): D1PreparedStatement[] {
  const inTournament =
    "(SELECT id FROM fixtures WHERE tournament_id = ?)";
  return [
    env.DB.prepare(
      `DELETE FROM rally_events WHERE fixture_id IN ${inTournament}`,
    ).bind(tournamentId),
    env.DB.prepare(
      `DELETE FROM fixture_participants WHERE fixture_id IN ${inTournament}`,
    ).bind(tournamentId),
    env.DB.prepare(
      `DELETE FROM referee_assignments WHERE fixture_id IN ${inTournament}`,
    ).bind(tournamentId),
    env.DB.prepare("DELETE FROM fixtures WHERE tournament_id = ?").bind(
      tournamentId,
    ),
  ];
}

// ---------------------------------------------------------------------------
// Draw generation (T-601) + preview/publish/void (T-602)
// ---------------------------------------------------------------------------

export const onRequestGenerateDraw: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireSupervisor(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const tournamentId = parsePositiveIntParam(params, "id");
  if (tournamentId === null) {
    return jsonError(404, "not_found", "Tournament not found.");
  }
  const tournament = await loadTournament(env, tournamentId);
  if (!tournament) {
    return jsonError(404, "not_found", "Tournament not found.");
  }
  if (tournament.status !== "closed" && tournament.status !== "drawn") {
    return jsonError(
      409,
      "conflict",
      "Registration must be closed before generating the draw.",
    );
  }

  const body = await parseJsonBody(request);
  if (body instanceof Response) return body;
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return jsonError(400, "validation_error", "Request body must be a JSON object.");
  }
  const fields = body as Record<string, unknown>;
  const unexpected = Object.keys(fields).filter((k) => k !== "seed");
  if (unexpected.length > 0) {
    return jsonError(
      400,
      "validation_error",
      `Unexpected field(s): ${unexpected.join(", ")}.`,
    );
  }
  let seed: number;
  if (fields.seed === undefined || fields.seed === null) {
    seed = crypto.getRandomValues(new Uint32Array(1))[0];
  } else if (
    typeof fields.seed !== "number" ||
    !Number.isInteger(fields.seed) ||
    fields.seed < 0 ||
    fields.seed > 4294967295
  ) {
    return jsonError(
      400,
      "validation_error",
      "seed must be an unsigned 32-bit integer.",
    );
  } else {
    seed = fields.seed;
  }

  const categoryRows = (
    await env.DB.prepare(
      "SELECT category, enabled FROM tournament_categories WHERE tournament_id = ?",
    )
      .bind(tournamentId)
      .all<{ category: string; enabled: number }>()
  ).results;
  const enabledCategories = CATEGORIES.filter(
    (c) => categoryRows.find((r) => r.category === c)?.enabled === 1,
  );

  interface DrawEntryRow {
    id: number;
    category: string;
    registrant_id: number;
    partner_id: number | null;
  }
  const rng = mulberry32(seed);
  const plans: { category: Category; descriptors: BracketFixtureDescriptor[] }[] = [];
  for (const category of enabledCategories) {
    const entries = (
      await env.DB.prepare(
        "SELECT id, category, registrant_id, partner_id FROM tournament_entries WHERE tournament_id = ? AND category = ? ORDER BY created_at ASC, id ASC",
      )
        .bind(tournamentId, category)
        .all<DrawEntryRow>()
    ).results;
    const seeded = shuffleWithRng(entries, rng).map((e) => ({
      entryId: e.id,
      userIds: e.partner_id ? [e.registrant_id, e.partner_id] : [e.registrant_id],
    }));
    plans.push({ category, descriptors: generateBracketFixtures(seeded) });
  }

  const nowIso = new Date().toISOString();
  if (tournament.status === "drawn") {
    await env.DB.batch(deleteFixturesStatements(env, tournamentId));
  }

  const keyToId = new Map<string, number>();
  const participantStatements: D1PreparedStatement[] = [];
  let fixtureCount = 0;
  const byCategory: Record<string, number> = {};

  for (const plan of plans) {
    byCategory[plan.category] = plan.descriptors.length;
    fixtureCount += plan.descriptors.length;
    for (const descriptor of plan.descriptors) {
      const sourceId = (
        slotKey: string | null,
      ): number | null => {
        if (!slotKey) return null;
        return keyToId.get(`${plan.category}:${slotKey}`) ?? null;
      };
      const slotSource = (
        slot: BracketFixtureDescriptor["team1"],
      ): { id: number | null; outcome: string | null } => {
        if (slot.kind === "winnerOf") return { id: sourceId(slot.fixtureKey), outcome: "winner" };
        if (slot.kind === "loserOf") return { id: sourceId(slot.fixtureKey), outcome: "loser" };
        return { id: null, outcome: null };
      };
      const t1 = slotSource(descriptor.team1);
      const t2 = slotSource(descriptor.team2);

      const created = await env.DB.prepare(
        "INSERT INTO fixtures (tournament_id, category, round_no, round_label, position, is_third_place, format, " +
          "team1_source_fixture_id, team1_source_outcome, team2_source_fixture_id, team2_source_outcome, status, created_at, updated_at) " +
          "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?) RETURNING id",
      )
        .bind(
          tournamentId,
          plan.category,
          descriptor.roundNo,
          descriptor.roundLabel,
          descriptor.position,
          descriptor.isThirdPlace ? 1 : 0,
          descriptor.format,
          t1.id,
          t1.outcome,
          t2.id,
          t2.outcome,
          nowIso,
          nowIso,
        )
        .first<{ id: number }>();
      const fixtureId = created!.id;
      keyToId.set(`${plan.category}:${descriptor.key}`, fixtureId);

      const addPlayers = (slot: BracketFixtureDescriptor["team1"], team: 1 | 2) => {
        if (slot.kind !== "players") return;
        for (const userId of slot.userIds) {
          participantStatements.push(
            env.DB.prepare(
              "INSERT INTO fixture_participants (fixture_id, user_id, team, created_at) VALUES (?, ?, ?, ?)",
            ).bind(fixtureId, userId, team, nowIso),
          );
        }
      };
      addPlayers(descriptor.team1, 1);
      addPlayers(descriptor.team2, 2);
    }
  }

  const statements: D1PreparedStatement[] = [
    ...participantStatements,
    env.DB.prepare(
      "UPDATE tournaments SET status = 'drawn', draw_seed = ?, updated_at = ? WHERE id = ?",
    ).bind(seed, nowIso, tournamentId),
  ];
  await env.DB.batch(statements);
  await insertAudit(
    env,
    guard.user.id,
    guard.user.student_id,
    "draw.generate",
    tournamentId,
    `tournament:${tournamentId}`,
    null,
  );

  return jsonOk({ tournamentId, seed, fixtureCount, byCategory });
};

export const onRequestPublishDraw: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireSupervisor(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const tournamentId = parsePositiveIntParam(params, "id");
  if (tournamentId === null) {
    return jsonError(404, "not_found", "Tournament not found.");
  }
  const tournament = await loadTournament(env, tournamentId);
  if (!tournament) {
    return jsonError(404, "not_found", "Tournament not found.");
  }
  if (tournament.status !== "drawn") {
    return jsonError(409, "conflict", "Draw must be generated before publishing.");
  }

  const fixtures = await loadFixtures(env, tournamentId);
  if (fixtures.length === 0) {
    return jsonError(409, "conflict", "No fixtures to publish — no entries were drawn.");
  }

  const scheduled = computeSchedule(
    fixtures.map((f) => ({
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
      startTimeMs: tournamentDayStartMs(tournament.starts_on),
      oneGameMs: tournament.one_game_minutes * 60000,
      bestOfThreeMs: tournament.best_of_3_minutes * 60000,
      changeoverMs: tournament.changeover_minutes * 60000,
    },
  );
  const scheduleById = new Map(scheduled.map((s) => [s.fixtureId, s]));

  const participants = await participantsByFixture(env, tournamentId);
  const roster = await rosterUsers(env, tournamentId);
  const assignments = assignReferees(
    fixtures.map((f) => {
      const s = scheduleById.get(f.id)!;
      return {
        id: f.id,
        estimatedStartMs: s.estimatedStartMs,
        endMs: s.endMs,
        court: s.court,
        participantUserIds: [
          ...(participants.get(f.id)?.[1] ?? []),
          ...(participants.get(f.id)?.[2] ?? []),
        ],
      };
    }),
    roster.map((r) => r.id),
  );
  const unassigned = [...assignments.values()].filter((v) => v === null).length;
  if (unassigned > 0) {
    return jsonError(
      409,
      "conflict",
      `Every fixture needs an assigned referee (${unassigned} unassigned). Add more referees to the roster.`,
    );
  }

  const nowIso = new Date().toISOString();
  const statements: D1PreparedStatement[] = [];
  for (const fixture of fixtures) {
    const s = scheduleById.get(fixture.id)!;
    const refereeId = assignments.get(fixture.id)!;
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
      env.DB.prepare(
        "INSERT INTO referee_assignments (fixture_id, referee_id, source, assigned_by, created_at) VALUES (?, ?, 'system', ?, ?)",
      ).bind(fixture.id, refereeId, guard.user.id, nowIso),
    );
  }
  statements.push(
    env.DB.prepare(
      "UPDATE tournaments SET status = 'published', updated_at = ? WHERE id = ?",
    ).bind(nowIso, tournamentId),
    env.DB.prepare(
      "INSERT INTO audit_log (actor_id, actor_student_id, action, target_id, target_student_id, reason) VALUES (?, ?, 'draw.publish', ?, ?, NULL)",
    ).bind(guard.user.id, guard.user.student_id, tournamentId, `tournament:${tournamentId}`),
  );
  await env.DB.batch(statements);

  const entryUserIds = new Set<number>();
  const entryRows = (
    await env.DB.prepare(
      "SELECT registrant_id, partner_id FROM tournament_entries WHERE tournament_id = ?",
    )
      .bind(tournamentId)
      .all<{ registrant_id: number; partner_id: number | null }>()
  ).results;
  for (const e of entryRows) {
    entryUserIds.add(e.registrant_id);
    if (e.partner_id) entryUserIds.add(e.partner_id);
  }
  await createNotifications(env, [...entryUserIds], "tournament_draw_published", {
    tournamentId,
  });
  for (const fixture of fixtures) {
    await createNotifications(
      env,
      [assignments.get(fixture.id)!],
      "referee_assignment",
      { tournamentId, fixtureId: fixture.id, category: fixture.category },
    );
  }

  const updated = (await loadTournament(env, tournamentId))!;
  return jsonOk(await getTournamentDetail(env, updated, guard.user.id));
};

export const onRequestVoidDraw: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireSupervisor(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const tournamentId = parsePositiveIntParam(params, "id");
  if (tournamentId === null) {
    return jsonError(404, "not_found", "Tournament not found.");
  }
  const body = await parseJsonBody(request);
  if (body instanceof Response) return body;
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
  const reason = typeof fields.reason === "string" ? fields.reason.trim() : "";
  if (reason.length === 0 || reason.length > 500) {
    return jsonError(
      400,
      "validation_error",
      "reason is required (1-500 characters).",
    );
  }

  const tournament = await loadTournament(env, tournamentId);
  if (!tournament) {
    return jsonError(404, "not_found", "Tournament not found.");
  }
  if (tournament.status !== "drawn" && tournament.status !== "published") {
    return jsonError(409, "conflict", "Only a drawn or published tournament can have its draw voided.");
  }
  const fixtures = await loadFixtures(env, tournamentId);
  if (fixtures.some((f) => f.started_at !== null || f.status !== "scheduled")) {
    return jsonError(
      409,
      "conflict",
      "Draw can only be voided before matches start.",
    );
  }

  const nowIso = new Date().toISOString();
  await env.DB.batch([
    ...deleteFixturesStatements(env, tournamentId),
    env.DB.prepare(
      "UPDATE tournaments SET status = 'closed', draw_seed = NULL, updated_at = ? WHERE id = ?",
    ).bind(nowIso, tournamentId),
    env.DB.prepare(
      "INSERT INTO audit_log (actor_id, actor_student_id, action, target_id, target_student_id, reason) VALUES (?, ?, 'draw.void', ?, ?, ?)",
    ).bind(guard.user.id, guard.user.student_id, tournamentId, `tournament:${tournamentId}`, reason),
  ]);

  const entryRows = (
    await env.DB.prepare(
      "SELECT registrant_id, partner_id FROM tournament_entries WHERE tournament_id = ?",
    )
      .bind(tournamentId)
      .all<{ registrant_id: number; partner_id: number | null }>()
  ).results;
  const recipients = new Set<number>();
  for (const e of entryRows) {
    recipients.add(e.registrant_id);
    if (e.partner_id) recipients.add(e.partner_id);
  }
  await createNotifications(env, [...recipients], "tournament_draw_voided", {
    tournamentId,
  });

  const updated = (await loadTournament(env, tournamentId))!;
  return jsonOk(await getTournamentDetail(env, updated, guard.user.id));
};

// ---------------------------------------------------------------------------
// Referee roster (T-604) + manual override (T-605)
// ---------------------------------------------------------------------------

async function rosterPayload(env: { DB: D1Database }, tournamentId: number) {
  const roster = await rosterUsers(env, tournamentId);
  return {
    referees: roster.map((u) => ({
      id: u.id,
      student_id: u.student_id,
      name: u.name,
      gender: u.gender,
      status: u.status,
    })),
  };
}

function parseStudentIdBody(
  value: unknown,
): { ok: true; studentId: string } | { ok: false; message: string } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, message: "Request body must be a JSON object." };
  }
  const fields = value as Record<string, unknown>;
  const unexpected = Object.keys(fields).filter((k) => k !== "studentId");
  if (unexpected.length > 0) {
    return { ok: false, message: `Unexpected field(s): ${unexpected.join(", ")}.` };
  }
  if (typeof fields.studentId !== "string" || !isValidStudentId(fields.studentId)) {
    return { ok: false, message: "studentId is invalid." };
  }
  return { ok: true, studentId: fields.studentId };
}

export const onRequestListReferees: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireSupervisor(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const tournamentId = parsePositiveIntParam(params, "id");
  if (tournamentId === null) {
    return jsonError(404, "not_found", "Tournament not found.");
  }
  if (!(await loadTournament(env, tournamentId))) {
    return jsonError(404, "not_found", "Tournament not found.");
  }
  return jsonOk(await rosterPayload(env, tournamentId));
};

export const onRequestAddReferee: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireSupervisor(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const tournamentId = parsePositiveIntParam(params, "id");
  if (tournamentId === null) {
    return jsonError(404, "not_found", "Tournament not found.");
  }
  const body = await parseJsonBody(request);
  if (body instanceof Response) return body;
  const parsed = parseStudentIdBody(body);
  if (!parsed.ok) {
    return jsonError(400, "validation_error", parsed.message);
  }
  const tournament = await loadTournament(env, tournamentId);
  if (!tournament) {
    return jsonError(404, "not_found", "Tournament not found.");
  }
  if (tournament.status === "completed" || tournament.status === "cancelled") {
    return jsonError(409, "conflict", "Roster cannot be changed for this tournament.");
  }
  const user = await env.DB.prepare(
    "SELECT id, student_id, name, gender, role, status FROM users WHERE student_id = ?",
  )
    .bind(parsed.studentId)
    .first<UserSummary>();
  if (!user) {
    return jsonError(400, "validation_error", "Referee student_id was not found.");
  }
  if (user.status !== "active") {
    return jsonError(400, "validation_error", "Referee account is not active.");
  }
  const existing = await env.DB.prepare(
    "SELECT id FROM referee_roster WHERE tournament_id = ? AND user_id = ?",
  )
    .bind(tournamentId, user.id)
    .first<{ id: number }>();
  if (existing) {
    return jsonError(409, "conflict", "Referee is already on the roster.");
  }
  const nowIso = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO referee_roster (tournament_id, user_id, created_at) VALUES (?, ?, ?)",
    ).bind(tournamentId, user.id, nowIso),
    env.DB.prepare(
      "INSERT INTO audit_log (actor_id, actor_student_id, action, target_id, target_student_id, reason) VALUES (?, ?, 'referee_roster.add', ?, ?, NULL)",
    ).bind(guard.user.id, guard.user.student_id, tournamentId, user.student_id),
  ]);
  return jsonOk(await rosterPayload(env, tournamentId), 201);
};

export const onRequestRemoveReferee: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireSupervisor(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const tournamentId = parsePositiveIntParam(params, "id");
  if (tournamentId === null) {
    return jsonError(404, "not_found", "Tournament not found.");
  }
  const body = await parseJsonBody(request);
  if (body instanceof Response) return body;
  const parsed = parseStudentIdBody(body);
  if (!parsed.ok) {
    return jsonError(400, "validation_error", parsed.message);
  }
  const tournament = await loadTournament(env, tournamentId);
  if (!tournament) {
    return jsonError(404, "not_found", "Tournament not found.");
  }
  const user = await env.DB.prepare(
    "SELECT id, student_id FROM users WHERE student_id = ?",
  )
    .bind(parsed.studentId)
    .first<{ id: number; student_id: string }>();
  const rosterRow = user
    ? await env.DB.prepare(
        "SELECT id FROM referee_roster WHERE tournament_id = ? AND user_id = ?",
      )
        .bind(tournamentId, user.id)
        .first<{ id: number }>()
    : null;
  if (!user || !rosterRow) {
    return jsonError(404, "not_found", "Referee not found on this roster.");
  }
  const live = await env.DB.prepare(
    "SELECT id FROM fixtures WHERE tournament_id = ? AND referee_id = ? AND status = 'live'",
  )
    .bind(tournamentId, user.id)
    .first<{ id: number }>();
  if (live) {
    return jsonError(
      409,
      "conflict",
      "Referee has a live match and cannot be removed right now.",
    );
  }

  const nowIso = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(
      "DELETE FROM referee_roster WHERE tournament_id = ? AND user_id = ?",
    ).bind(tournamentId, user.id),
    env.DB.prepare(
      "UPDATE fixtures SET referee_id = NULL, updated_at = ? WHERE tournament_id = ? AND referee_id = ? AND status = 'scheduled'",
    ).bind(nowIso, tournamentId, user.id),
    env.DB.prepare(
      "INSERT INTO audit_log (actor_id, actor_student_id, action, target_id, target_student_id, reason) VALUES (?, ?, 'referee_roster.remove', ?, ?, NULL)",
    ).bind(guard.user.id, guard.user.student_id, tournamentId, user.student_id),
  ]);
  return jsonOk(await rosterPayload(env, tournamentId));
};

export const onRequestOverrideReferee: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireSupervisor(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const tournamentId = parsePositiveIntParam(params, "id");
  const fixtureId = parsePositiveIntParam(params, "fixtureId");
  if (tournamentId === null || fixtureId === null) {
    return jsonError(404, "not_found", "Fixture not found.");
  }
  const body = await parseJsonBody(request);
  if (body instanceof Response) return body;
  const parsed = parseStudentIdBody(body);
  if (!parsed.ok) {
    return jsonError(400, "validation_error", parsed.message);
  }

  const tournament = await loadTournament(env, tournamentId);
  if (!tournament) {
    return jsonError(404, "not_found", "Tournament not found.");
  }
  const fixtures = await loadFixtures(env, tournamentId);
  const fixture = fixtures.find((f) => f.id === fixtureId);
  if (!fixture) {
    return jsonError(404, "not_found", "Fixture not found.");
  }
  if (fixture.status !== "scheduled") {
    return jsonError(409, "conflict", "Only scheduled fixtures can be reassigned.");
  }
  if (!fixture.estimated_start || !fixture.slot_minutes) {
    return jsonError(409, "conflict", "Fixture has no scheduled time yet (publish the draw first).");
  }

  const user = await env.DB.prepare(
    "SELECT id, student_id, name, gender, role, status FROM users WHERE student_id = ?",
  )
    .bind(parsed.studentId)
    .first<UserSummary>();
  if (!user) {
    return jsonError(400, "validation_error", "Referee student_id was not found.");
  }
  if (user.status !== "active") {
    return jsonError(400, "validation_error", "Referee account is not active.");
  }
  const roster = await rosterUsers(env, tournamentId);
  if (!roster.some((r) => r.id === user.id)) {
    return jsonError(400, "validation_error", "Referee is not on this tournament's roster.");
  }

  const participants = await participantsByFixture(env, tournamentId);
  const mine = participants.get(fixtureId);
  if (mine && ([...mine[1], ...mine[2]].includes(user.id))) {
    return jsonError(400, "validation_error", "Referee cannot also play in this fixture.");
  }

  const startMs = Date.parse(fixture.estimated_start);
  const endMs = startMs + fixture.slot_minutes * 60000;
  for (const other of fixtures) {
    if (other.id === fixtureId || !other.estimated_start || !other.slot_minutes) continue;
    const oStart = Date.parse(other.estimated_start);
    const oEnd = oStart + other.slot_minutes * 60000;
    if (!(startMs < oEnd && oStart < endMs)) continue;
    const otherPlayers = participants.get(other.id);
    if (
      other.referee_id === user.id ||
      otherPlayers?.[1].includes(user.id) ||
      otherPlayers?.[2].includes(user.id)
    ) {
      return jsonError(
        409,
        "conflict",
        "Referee is already playing or refereeing an overlapping fixture.",
      );
    }
  }

  const nowIso = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(
      "UPDATE fixtures SET referee_id = ?, updated_at = ? WHERE id = ?",
    ).bind(user.id, nowIso, fixtureId),
    env.DB.prepare(
      "INSERT INTO referee_assignments (fixture_id, referee_id, source, assigned_by, created_at) VALUES (?, ?, 'override', ?, ?)",
    ).bind(fixtureId, user.id, guard.user.id, nowIso),
    env.DB.prepare(
      "INSERT INTO audit_log (actor_id, actor_student_id, action, target_id, target_student_id, reason) VALUES (?, ?, 'referee.override', ?, ?, NULL)",
    ).bind(guard.user.id, guard.user.student_id, fixtureId, user.student_id),
  ]);
  await createNotifications(env, [user.id], "referee_assignment", {
    tournamentId,
    fixtureId,
    category: fixture.category,
  });

  return jsonOk({ fixtureId, referee: { id: user.id, student_id: user.student_id, name: user.name } });
};
