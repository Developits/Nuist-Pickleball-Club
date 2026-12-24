import {
  CATEGORY_FORMAT,
  CATEGORY_LABELS,
  deriveCategory,
  isCategory,
  type Category,
  type MatchFormat,
} from "../../src/lib/category.ts";
import { isValidStudentId } from "../../src/lib/studentId.ts";
import {
  requireAuthenticatedUser,
  type AuthGuardEnv,
  type AuthenticatedUser,
} from "./authGuard.ts";
import { createNotifications } from "./notifications.ts";

/** Provisional default (PRD §10 tuning item): max simultaneous active
 * challenges (pending/accepted/started) per involved student. */
export const ACTIVE_CHALLENGE_LIMIT = 5;
export const CHALLENGE_EXPIRY_MS = 3 * 24 * 60 * 60 * 1000;

// Both readiness and start must validate the live roster inside the write.
export const ALL_APPROVED_SQL = `referee_accepted_at IS NOT NULL AND
  (SELECT COUNT(accepted_at) FROM challenge_participants WHERE challenge_id = challenges.id)
  = CASE WHEN format = 'singles' THEN 2 ELSE 4 END`;

const PENDING_INVITATION_SQL = `id = ? AND status = 'pending' AND match_id IS NULL
  AND expires_at = ? AND expires_at > ?`;

export interface ChallengeRow {
  id: number;
  format: string;
  category: string;
  status: string;
  created_by: number;
  referee_id: number;
  referee_accepted_at: string | null;
  declined_by: number | null;
  expires_at: string;
  match_id: number | null;
  created_at: string;
  updated_at: string;
}

interface UserSummary {
  id: number;
  student_id: string;
  name: string;
  gender: string;
  role: string;
  status: string;
}

const CHALLENGE_COLUMNS =
  "id, format, category, status, created_by, referee_id, referee_accepted_at, declined_by, expires_at, match_id, created_at, updated_at";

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

export function parseChallengeId(params: {
  id?: string | string[];
}): number | null {
  const raw = params.id;
  if (typeof raw !== "string" || !/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function loadChallenge(
  env: { DB: D1Database },
  id: number,
): Promise<ChallengeRow | null> {
  return env.DB.prepare(
    `SELECT ${CHALLENGE_COLUMNS} FROM challenges WHERE id = ?`,
  )
    .bind(id)
    .first<ChallengeRow>();
}

async function participantIds(
  env: { DB: D1Database },
  challengeId: number,
): Promise<number[]> {
  const result = await env.DB.prepare(
    "SELECT user_id FROM challenge_participants WHERE challenge_id = ?",
  )
    .bind(challengeId)
    .all<{ user_id: number }>();
  return result.results.map((r) => r.user_id);
}

export async function involvedUserIds(
  env: { DB: D1Database },
  challenge: ChallengeRow,
): Promise<number[]> {
  const participants = await participantIds(env, challenge.id);
  return [...new Set([challenge.created_by, challenge.referee_id, ...participants])];
}

/**
 * Lazily expire a pending/accepted challenge whose 3-day window passed.
 * Only the caller winning the guarded UPDATE sends expiry notifications.
 * Returns the (possibly updated) row.
 */
export async function expireChallengeIfStale(
  env: { DB: D1Database },
  challenge: ChallengeRow,
  now: Date,
): Promise<ChallengeRow> {
  if (challenge.status !== "pending" && challenge.status !== "accepted") {
    return challenge;
  }
  const nowIso = now.toISOString();
  if (challenge.expires_at > nowIso) {
    return challenge;
  }
  const result = await env.DB.prepare(
    "UPDATE challenges SET status = 'expired', updated_at = ? WHERE id = ? AND status IN ('pending', 'accepted')",
  )
    .bind(nowIso, challenge.id)
    .run();
  if (result.meta.changes === 0) {
    return challenge;
  }
  const expired: ChallengeRow = { ...challenge, status: "expired", updated_at: nowIso };
  await createNotifications(
    env,
    await involvedUserIds(env, expired),
    "challenge_expired",
    { challengeId: expired.id, category: expired.category },
  );
  return expired;
}

export async function expireStaleChallenges(
  env: { DB: D1Database },
  now: Date,
): Promise<void> {
  const rows = (
    await env.DB.prepare(
      `SELECT ${CHALLENGE_COLUMNS} FROM challenges WHERE status IN ('pending', 'accepted') AND expires_at <= ? ORDER BY id ASC`,
    )
      .bind(now.toISOString())
      .all<ChallengeRow>()
  ).results;
  for (const row of rows) {
    await expireChallengeIfStale(env, row, now);
  }
}

export async function serializeChallenge(
  env: { DB: D1Database },
  challenge: ChallengeRow,
): Promise<Record<string, unknown>> {
  const players = (
    await env.DB.prepare(
      "SELECT cp.team, cp.accepted_at, u.id, u.student_id, u.name, u.gender " +
        "FROM challenge_participants cp JOIN users u ON u.id = cp.user_id " +
        "WHERE cp.challenge_id = ? ORDER BY cp.team ASC, u.id ASC",
    )
      .bind(challenge.id)
      .all<{
        team: number;
        accepted_at: string | null;
        id: number;
        student_id: string;
        name: string;
        gender: string;
      }>()
  ).results;

  const referee = await env.DB.prepare(
    "SELECT id, student_id, name, gender, role, status FROM users WHERE id = ?",
  )
    .bind(challenge.referee_id)
    .first<UserSummary>();

  let match: Record<string, unknown> | null = null;
  if (challenge.match_id !== null) {
    const matchRow = await env.DB.prepare(
      "SELECT id, challenge_id, category, status, referee_id, correction_deadline, submitted_at, voided_at, voided_by, void_reason FROM matches WHERE id = ?",
    )
      .bind(challenge.match_id)
      .first<Record<string, unknown>>();
    if (matchRow) {
      const game = await env.DB.prepare(
        "SELECT team1_score, team2_score, winner_team, correction_count FROM game_records WHERE match_id = ? AND game_no = 1",
      )
        .bind(challenge.match_id)
        .first<Record<string, unknown>>();
      match = { ...matchRow, game: game ?? null };
    }
  }

  return {
    id: challenge.id,
    format: challenge.format,
    category: challenge.category,
    status: challenge.status,
    created_by: challenge.created_by,
    referee: referee
      ? {
          id: referee.id,
          student_id: referee.student_id,
          name: referee.name,
          gender: referee.gender,
        }
      : null,
    referee_accepted: challenge.referee_accepted_at !== null,
    players: players.map((p) => ({
      id: p.id,
      student_id: p.student_id,
      name: p.name,
      gender: p.gender,
      team: p.team,
      accepted: p.accepted_at !== null,
    })),
    expires_at: challenge.expires_at,
    match_id: challenge.match_id,
    match,
    created_at: challenge.created_at,
    updated_at: challenge.updated_at,
  };
}

async function getUserByStudentId(
  env: { DB: D1Database },
  studentId: string,
): Promise<UserSummary | null> {
  return env.DB.prepare(
    "SELECT id, student_id, name, gender, role, status FROM users WHERE student_id = ?",
  )
    .bind(studentId)
    .first<UserSummary>();
}

async function countActiveChallenges(
  env: { DB: D1Database },
  userId: number,
): Promise<number> {
  const row = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM challenges c WHERE c.status IN ('pending', 'accepted', 'started') " +
      "AND (c.created_by = ? OR c.referee_id = ? OR EXISTS (SELECT 1 FROM challenge_participants cp WHERE cp.challenge_id = c.id AND cp.user_id = ?))",
  )
    .bind(userId, userId, userId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export type CreateChallengeBody =
  | {
      ok: true;
      format: MatchFormat;
      team1StudentIds: string[];
      team2StudentIds: string[];
      refereeStudentId: string | null;
      refereeSelf: boolean;
      category: Category | null;
    }
  | { ok: false; message: string };

export function parseCreateChallengeBody(
  value: unknown,
): CreateChallengeBody {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, message: "Request body must be a JSON object." };
  }
  const fields = value as Record<string, unknown>;
  const allowed = new Set([
    "category",
    "format",
    "team1StudentIds",
    "team2StudentIds",
    "refereeStudentId",
    "refereeSelf",
  ]);
  const unexpected = Object.keys(fields).filter((k) => !allowed.has(k));
  if (unexpected.length > 0) {
    return {
      ok: false,
      message: `Unexpected field(s): ${unexpected.join(", ")}.`,
    };
  }

  const { category, format, team1StudentIds, team2StudentIds, refereeStudentId, refereeSelf } =
    fields;
  if (category !== undefined && !isCategory(category)) {
    return { ok: false, message: "category is invalid." };
  }
  if (format !== "singles" && format !== "doubles") {
    return { ok: false, message: "format must be 'singles' or 'doubles'." };
  }
  if (isCategory(category) && CATEGORY_FORMAT[category] !== format) {
    return {
      ok: false,
      message: "category does not match format.",
    };
  }
  const expectedSize = format === "singles" ? 1 : 2;
  const readTeam = (team: unknown, label: string): string[] | string => {
    if (!Array.isArray(team) || team.length !== expectedSize) {
      return `${label} must list exactly ${expectedSize} player(s).`;
    }
    for (const studentId of team) {
      if (typeof studentId !== "string" || !isValidStudentId(studentId)) {
        return `${label} contains an invalid student_id.`;
      }
    }
    return team as string[];
  };
  const team1 = readTeam(team1StudentIds, "team1");
  if (typeof team1 === "string") return { ok: false, message: team1 };
  const team2 = readTeam(team2StudentIds, "team2");
  if (typeof team2 === "string") return { ok: false, message: team2 };

  if (refereeSelf !== undefined && typeof refereeSelf !== "boolean") {
    return { ok: false, message: "refereeSelf must be a boolean." };
  }
  const selfReferee = refereeSelf === true;
  let refereeIdStudent: string | null = null;
  if (refereeStudentId !== undefined && refereeStudentId !== null) {
    if (typeof refereeStudentId !== "string" || !isValidStudentId(refereeStudentId)) {
      return { ok: false, message: "refereeStudentId is invalid." };
    }
    refereeIdStudent = refereeStudentId;
  }
  if (selfReferee && refereeIdStudent !== null) {
    return {
      ok: false,
      message: "Choose either refereeSelf or refereeStudentId, not both.",
    };
  }
  if (!selfReferee && refereeIdStudent === null) {
    return {
      ok: false,
      message: "Choose a referee or set refereeSelf.",
    };
  }

  const allProvided = [
    ...team1,
    ...team2,
    ...(refereeIdStudent ? [refereeIdStudent] : []),
  ];
  if (new Set(allProvided).size !== allProvided.length) {
    return { ok: false, message: "Players and referee must be distinct students." };
  }

  return {
    ok: true,
    format,
    team1StudentIds: team1,
    team2StudentIds: team2,
    refereeStudentId: refereeIdStudent,
    refereeSelf: selfReferee,
    category: isCategory(category) ? category : null,
  };
}

export const onRequestCreateChallenge: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const actor: AuthenticatedUser = guard.user;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "validation_error", "Request body must be valid JSON.");
  }
  const parsed = parseCreateChallengeBody(body);
  if (!parsed.ok) {
    return jsonError(400, "validation_error", parsed.message);
  }

  const now = new Date();
  const nowIso = now.toISOString();
  await expireStaleChallenges(env, now);

  const resolveTeam = async (studentIds: string[]) => {
    const users: UserSummary[] = [];
    for (const studentId of studentIds) {
      const user = await getUserByStudentId(env, studentId);
      if (!user) return null;
      users.push(user);
    }
    return users;
  };

  const team1Users = await resolveTeam(parsed.team1StudentIds);
  const team2Users = await resolveTeam(parsed.team2StudentIds);
  if (!team1Users || !team2Users) {
    return jsonError(400, "validation_error", "A player student_id was not found.");
  }

  let referee: UserSummary;
  if (parsed.refereeSelf) {
    referee = {
      id: actor.id,
      student_id: actor.student_id,
      name: actor.name,
      gender: actor.gender,
      role: actor.role,
      status: actor.status,
    };
  } else {
    const found = await getUserByStudentId(env, parsed.refereeStudentId!);
    if (!found) {
      return jsonError(400, "validation_error", "Referee student_id was not found.");
    }
    referee = found;
  }

  const playerIds = [...team1Users, ...team2Users].map((u) => u.id);
  if (playerIds.includes(referee.id)) {
    return jsonError(
      400,
      "validation_error",
      "The referee cannot also be a player in the match.",
    );
  }
  if (!parsed.refereeSelf && !playerIds.includes(actor.id)) {
    return jsonError(
      400,
      "validation_error",
      "You must be a player in the challenge you create, or referee it yourself.",
    );
  }

  const involved = [...playerIds, referee.id];
  const statusById = new Map(
    [...team1Users, ...team2Users, referee].map((u) => [u.id, u.status]),
  );
  if (involved.some((id) => statusById.get(id) !== "active")) {
    return jsonError(
      400,
      "validation_error",
      "All players and the referee must have active accounts.",
    );
  }

  const derived = deriveCategory({
    format: parsed.format,
    team1: team1Users.map((u) => ({ id: u.id, gender: u.gender as "male" | "female" })),
    team2: team2Users.map((u) => ({ id: u.id, gender: u.gender as "male" | "female" })),
  });
  if (!derived.ok) {
    return jsonError(400, "validation_error", derived.message);
  }
  if (parsed.category !== null && parsed.category !== derived.category) {
    return jsonError(
      400,
      "validation_error",
      `These players form ${CATEGORY_LABELS[derived.category]}, not ${CATEGORY_LABELS[parsed.category]}.`,
    );
  }
  const category: Category = derived.category;

  for (const userId of involved) {
    if ((await countActiveChallenges(env, userId)) >= ACTIVE_CHALLENGE_LIMIT) {
      return jsonError(
        409,
        "conflict",
        "A participant has reached the active challenge limit.",
      );
    }
  }

  const expiresAt = new Date(now.getTime() + CHALLENGE_EXPIRY_MS).toISOString();
  const created = await env.DB.prepare(
    "INSERT INTO challenges (format, category, status, created_by, referee_id, referee_accepted_at, expires_at, created_at, updated_at) " +
      "VALUES (?, ?, 'pending', ?, ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(
      parsed.format,
      category,
      actor.id,
      referee.id,
      parsed.refereeSelf ? nowIso : null,
      expiresAt,
      nowIso,
      nowIso,
    )
    .first<{ id: number }>();
  if (!created) {
    console.error("challenge_create_failed");
    return jsonError(500, "internal_error", "Challenge creation failed. Please try again.");
  }
  const challengeId = created.id;

  const participantStatements: D1PreparedStatement[] = [];
  const addParticipants = (users: UserSummary[], team: 1 | 2) => {
    for (const user of users) {
      participantStatements.push(
        env.DB.prepare(
          "INSERT INTO challenge_participants (challenge_id, user_id, team, accepted_at) VALUES (?, ?, ?, ?)",
        ).bind(challengeId, user.id, team, user.id === actor.id ? nowIso : null),
      );
    }
  };
  addParticipants(team1Users, 1);
  addParticipants(team2Users, 2);
  await env.DB.batch(participantStatements);

  await createNotifications(
    env,
    involved.filter((id) => id !== actor.id),
    "challenge_received",
    { challengeId, category },
  );

  const row = await loadChallenge(env, challengeId);
  return jsonOk({ challenge: await serializeChallenge(env, row!) }, 201);
};

// ---------------------------------------------------------------------------
// Update / delete (creator only, before start)
// ---------------------------------------------------------------------------

export const onRequestUpdateChallenge: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) return guard.response;
  const actor: AuthenticatedUser = guard.user;
  const id = parseChallengeId(params);
  if (id === null) return jsonError(404, "not_found", "Challenge not found.");
  const now = new Date();
  const nowIso = now.toISOString();
  let challenge = await loadChallenge(env, id);
  if (!challenge) return jsonError(404, "not_found", "Challenge not found.");
  challenge = await expireChallengeIfStale(env, challenge, now);
  if (challenge.created_by !== actor.id) {
    return jsonError(403, "forbidden", "Only the creator can edit this challenge.");
  }
  if (challenge.status !== "pending" && challenge.status !== "accepted") {
    return jsonError(409, "conflict", "Only a pending or accepted challenge can be edited.");
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "validation_error", "Request body must be valid JSON.");
  }
  const parsed = parseCreateChallengeBody(body);
  if (!parsed.ok) return jsonError(400, "validation_error", parsed.message);

  const resolveTeam = async (studentIds: string[]) => {
    const users: UserSummary[] = [];
    for (const studentId of studentIds) {
      const user = await getUserByStudentId(env, studentId);
      if (!user) return null;
      users.push(user);
    }
    return users;
  };
  const team1Users = await resolveTeam(parsed.team1StudentIds);
  const team2Users = await resolveTeam(parsed.team2StudentIds);
  if (!team1Users || !team2Users) {
    return jsonError(400, "validation_error", "A player student_id was not found.");
  }
  let referee: UserSummary;
  if (parsed.refereeSelf) {
    referee = { id: actor.id, student_id: actor.student_id, name: actor.name, gender: actor.gender, role: actor.role, status: actor.status };
  } else {
    const found = await getUserByStudentId(env, parsed.refereeStudentId!);
    if (!found) return jsonError(400, "validation_error", "Referee student_id was not found.");
    referee = found;
  }
  const playerIds = [...team1Users, ...team2Users].map((u) => u.id);
  if (playerIds.includes(referee.id)) {
    return jsonError(400, "validation_error", "The referee cannot also be a player in the match.");
  }
  if (!parsed.refereeSelf && !playerIds.includes(actor.id)) {
    return jsonError(400, "validation_error", "You must be a player in the challenge you create, or referee it yourself.");
  }
  const involved = [...playerIds, referee.id];
  const statusById = new Map([...team1Users, ...team2Users, referee].map((u) => [u.id, u.status]));
  if (involved.some((uid) => statusById.get(uid) !== "active")) {
    return jsonError(400, "validation_error", "All players and the referee must have active accounts.");
  }
  const derived = deriveCategory({
    format: parsed.format,
    team1: team1Users.map((u) => ({ id: u.id, gender: u.gender as "male" | "female" })),
    team2: team2Users.map((u) => ({ id: u.id, gender: u.gender as "male" | "female" })),
  });
  if (!derived.ok) return jsonError(400, "validation_error", derived.message);
  if (parsed.category !== null && parsed.category !== derived.category) {
    return jsonError(400, "validation_error", `These players form ${CATEGORY_LABELS[derived.category]}, not ${CATEGORY_LABELS[parsed.category]}.`);
  }
  const category: Category = derived.category;
  const previousInvolved = await involvedUserIds(env, challenge);
  // An edit renews the invitation. Keep its expiry distinct even for two
  // writes in one millisecond; individual approvals do not change this value.
  const expiresAt = new Date(Math.max(
    now.getTime() + CHALLENGE_EXPIRY_MS, Date.parse(challenge.expires_at) + 1,
  )).toISOString();
  // A zero-row UPDATE does not abort a D1 batch. Guard each roster write
  // against the same snapshot and change the parent row last.
  const editable = `id = ? AND created_by = ? AND status = ? AND match_id IS NULL
    AND expires_at = ? AND expires_at > ?`;
  const snapshot = [id, actor.id, challenge.status, challenge.expires_at, new Date().toISOString()];
  const statements: D1PreparedStatement[] = [
    env.DB.prepare(
      `DELETE FROM challenge_participants WHERE challenge_id IN (SELECT id FROM challenges WHERE ${editable})`,
    ).bind(...snapshot),
  ];
  const addParticipants = (users: UserSummary[], team: 1 | 2) => {
    for (const user of users) {
      statements.push(
        env.DB.prepare(
          `INSERT INTO challenge_participants (challenge_id, user_id, team, accepted_at)
           SELECT id, ?, ?, ? FROM challenges WHERE ${editable}`,
        ).bind(user.id, team, user.id === actor.id ? nowIso : null, ...snapshot),
      );
    }
  };
  addParticipants(team1Users, 1);
  addParticipants(team2Users, 2);
  statements.push(env.DB.prepare(
    `UPDATE challenges SET format = ?, category = ?, status = 'pending', referee_id = ?,
     referee_accepted_at = ?, expires_at = ?, updated_at = ? WHERE ${editable}`,
  ).bind(parsed.format, category, referee.id, parsed.refereeSelf ? nowIso : null, expiresAt, nowIso, ...snapshot));
  const results = await env.DB.batch(statements);
  if ((results.at(-1)?.meta.changes ?? 0) === 0) {
    return jsonError(409, "conflict", "Challenge changed; reload before editing.");
  }
  const removed = previousInvolved.filter((uid) => !involved.includes(uid) && uid !== actor.id);
  await createNotifications(env, involved.filter((uid) => uid !== actor.id), "challenge_received", { challengeId: id, category });
  if (removed.length > 0) {
    await createNotifications(env, removed, "challenge_updated", { challengeId: id, category });
  }
  const row = await loadChallenge(env, id);
  return jsonOk({ challenge: await serializeChallenge(env, row!) });
};

export const onRequestDeleteChallenge: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) return guard.response;
  const actor: AuthenticatedUser = guard.user;
  const id = parseChallengeId(params);
  if (id === null) return jsonError(404, "not_found", "Challenge not found.");
  const now = new Date();
  let challenge = await loadChallenge(env, id);
  if (!challenge) return jsonError(404, "not_found", "Challenge not found.");
  challenge = await expireChallengeIfStale(env, challenge, now);
  if (challenge.created_by !== actor.id) {
    return jsonError(403, "forbidden", "Only the creator can delete this challenge.");
  }
  if (challenge.status !== "pending") {
    return jsonError(409, "conflict", "Only a pending challenge can be deleted.");
  }
  const involved = await involvedUserIds(env, challenge);
  const deletable = `${PENDING_INVITATION_SQL} AND created_by = ?`;
  const snapshot = [id, challenge.expires_at, new Date().toISOString(), actor.id];
  // Migration 0015 cascades participant removal only when the parent is deleted.
  const results = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO audit_log (actor_id, actor_student_id, action, target_id, target_student_id, reason)
       SELECT created_by, ?, 'challenge.delete', id, ?, NULL FROM challenges WHERE ${deletable}`,
    ).bind(actor.student_id, `challenge:${id}`, ...snapshot),
    env.DB.prepare(`DELETE FROM challenges WHERE ${deletable}`).bind(...snapshot),
  ]);
  if ((results[1]?.meta.changes ?? 0) === 0) {
    return jsonError(409, "conflict", "Challenge changed; reload before deleting.");
  }
  await createNotifications(
    env,
    involved.filter((uid) => uid !== actor.id),
    "challenge_updated",
    { challengeId: id, category: challenge.category },
  );
  return jsonOk({ ok: true, removedId: id });
};

// ---------------------------------------------------------------------------
// List / detail
// ---------------------------------------------------------------------------

type ChallengeListStatus = "active" | "completed" | "all";

const LIST_STATUS_CLAUSES: Record<ChallengeListStatus, string> = {
  active: "c.status IN ('pending', 'accepted', 'started')",
  completed: "c.status IN ('completed', 'declined', 'expired')",
  all: "1 = 1",
};

export const onRequestListChallenges: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  await expireStaleChallenges(env, new Date());

  const params = new URL(request.url).searchParams;
  const statusParam = params.get("status") ?? "active";
  if (statusParam !== "active" && statusParam !== "completed" && statusParam !== "all") {
    return jsonError(
      400,
      "validation_error",
      "status must be 'active', 'completed', or 'all'.",
    );
  }
  const status = statusParam as ChallengeListStatus;

  let limit = 10;
  const limitParam = params.get("limit");
  if (limitParam !== null) {
    const parsed = Number(limitParam);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 50) {
      return jsonError(400, "validation_error", "limit must be 1-50.");
    }
    limit = parsed;
  }
  let before: number | null = null;
  const beforeParam = params.get("before");
  if (beforeParam !== null) {
    const parsed = Number(beforeParam);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      return jsonError(400, "validation_error", "before must be a positive integer.");
    }
    before = parsed;
  }

  const involved =
    "c.created_by = ? OR c.referee_id = ? " +
    "OR EXISTS (SELECT 1 FROM challenge_participants cp WHERE cp.challenge_id = c.id AND cp.user_id = ?)";
  const bindUser = (sql: string) =>
    env.DB.prepare(sql).bind(guard.user.id, guard.user.id, guard.user.id);

  const [activeCount, completedCount] = await Promise.all([
    bindUser(
      `SELECT COUNT(*) AS n FROM challenges c WHERE (${involved}) AND (${LIST_STATUS_CLAUSES.active})`,
    ).first<{ n: number }>(),
    bindUser(
      `SELECT COUNT(*) AS n FROM challenges c WHERE (${involved}) AND (${LIST_STATUS_CLAUSES.completed})`,
    ).first<{ n: number }>(),
  ]);

  let sql =
    "SELECT c.* FROM challenges c WHERE (" +
    involved +
    ") AND (" +
    LIST_STATUS_CLAUSES[status] +
    ")";
  if (before !== null) sql += " AND c.id < ?";
  sql += " ORDER BY c.id DESC LIMIT ?";
  const listParams: number[] = [guard.user.id, guard.user.id, guard.user.id];
  if (before !== null) listParams.push(before);
  listParams.push(limit + 1);
  const rows = (
    await env.DB.prepare(sql).bind(...listParams).all<ChallengeRow>()
  ).results;

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const challenges = [];
  for (const row of pageRows) {
    challenges.push(await serializeChallenge(env, row));
  }
  return jsonOk({
    challenges,
    hasMore,
    counts: {
      active: activeCount?.n ?? 0,
      completed: completedCount?.n ?? 0,
    },
  });
};

async function loadVisibleChallenge(
  env: AuthGuardEnv,
  actor: AuthenticatedUser,
  id: number,
  now: Date,
): Promise<
  | { ok: true; challenge: ChallengeRow }
  | { ok: false; response: Response }
> {
  const loaded = await loadChallenge(env, id);
  if (!loaded) {
    return {
      ok: false,
      response: jsonError(404, "not_found", "Challenge not found."),
    };
  }
  const challenge = await expireChallengeIfStale(env, loaded, now);
  const involved = await involvedUserIds(env, challenge);
  if (!involved.includes(actor.id)) {
    return {
      ok: false,
      response: jsonError(
        403,
        "forbidden",
        "You are not part of this challenge.",
      ),
    };
  }
  return { ok: true, challenge };
}

export const onRequestGetChallenge: PagesFunction<AuthGuardEnv> = async ({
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
  const loaded = await loadVisibleChallenge(env, guard.user, id, new Date());
  if (!loaded.ok) {
    return loaded.response;
  }
  return jsonOk({ challenge: await serializeChallenge(env, loaded.challenge) });
};

// ---------------------------------------------------------------------------
// Accept / decline
// ---------------------------------------------------------------------------

export const onRequestAcceptChallenge: PagesFunction<AuthGuardEnv> = async ({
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
  const loaded = await loadVisibleChallenge(env, guard.user, id, now);
  if (!loaded.ok) {
    return loaded.response;
  }
  const challenge = loaded.challenge;
  if (challenge.status === "expired") {
    return jsonError(409, "conflict", "Challenge has expired.");
  }
  if (challenge.status !== "pending") {
    return jsonError(
      409,
      "conflict",
      "Challenge is no longer pending acceptance.",
    );
  }

  const actor = guard.user;
  const snapshot = [id, challenge.expires_at, new Date().toISOString()];
  const approve = actor.id === challenge.referee_id
    ? env.DB.prepare(
        `UPDATE challenges SET referee_accepted_at = ?, updated_at = ?
         WHERE ${PENDING_INVITATION_SQL} AND referee_id = ? AND referee_accepted_at IS NULL`,
      ).bind(nowIso, nowIso, ...snapshot, actor.id)
    : env.DB.prepare(
        `UPDATE challenge_participants SET accepted_at = ?
         WHERE user_id = ? AND accepted_at IS NULL AND challenge_id IN
         (SELECT id FROM challenges WHERE ${PENDING_INVITATION_SQL})`,
      ).bind(nowIso, actor.id, ...snapshot);
  const [approval, ready] = await env.DB.batch([
    approve,
    env.DB.prepare(
      `UPDATE challenges SET status = 'accepted', updated_at = ?
       WHERE ${PENDING_INVITATION_SQL} AND ${ALL_APPROVED_SQL}`,
    ).bind(nowIso, ...snapshot),
  ]);
  const freshChallenge = await loadChallenge(env, id);
  if (!freshChallenge || freshChallenge.expires_at !== challenge.expires_at ||
      (!approval.meta.changes && freshChallenge.status !== "pending")) {
    return jsonError(409, "conflict", "Challenge changed; reload before accepting.");
  }
  if (ready.meta.changes) {
    const involved = await involvedUserIds(env, freshChallenge);
    await createNotifications(
      env,
      involved.filter((uid) => uid !== actor.id),
      "challenge_ready",
      { challengeId: challenge.id, category: challenge.category },
    );
  } else if (approval.meta.changes && actor.id !== freshChallenge.created_by) {
    await createNotifications(
      env,
      [freshChallenge.created_by],
      "challenge_accepted",
      { challengeId: challenge.id, category: challenge.category },
    );
  }
  return jsonOk({ challenge: await serializeChallenge(env, freshChallenge) });
};

export const onRequestDeclineChallenge: PagesFunction<AuthGuardEnv> = async ({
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
  const loaded = await loadVisibleChallenge(env, guard.user, id, now);
  if (!loaded.ok) {
    return loaded.response;
  }
  const challenge = loaded.challenge;
  if (challenge.status === "expired") {
    return jsonError(409, "conflict", "Challenge has expired.");
  }
  if (challenge.status !== "pending") {
    return jsonError(
      409,
      "conflict",
      "Challenge is no longer pending acceptance.",
    );
  }

  const result = await env.DB.prepare(
    `UPDATE challenges SET status = 'declined', declined_by = ?, updated_at = ? WHERE ${PENDING_INVITATION_SQL}`,
  )
    .bind(guard.user.id, nowIso, id, challenge.expires_at, new Date().toISOString())
    .run();
  if (!result.meta.changes) {
    return jsonError(409, "conflict", "Challenge changed; reload before declining.");
  }

  const involved = await involvedUserIds(env, challenge);
  await createNotifications(
    env,
    involved.filter((uid) => uid !== guard.user.id),
    "challenge_declined",
    { challengeId: challenge.id, category: challenge.category },
  );

  const declined = (await loadChallenge(env, challenge.id))!;
  return jsonOk({ challenge: await serializeChallenge(env, declined) });
};
