import {
  CATEGORIES,
  CATEGORY_FORMAT,
  categoryForTeam,
  isCategory,
  isGenderAllowedInCategory,
  type Category,
} from "../../src/lib/category.ts";
import { isValidStudentId } from "../../src/lib/studentId.ts";
import {
  requireAuthenticatedUser,
  requireSupervisor,
  type AuthGuardEnv,
  type AuthenticatedUser,
} from "./authGuard.ts";
import { createNotifications } from "./notifications.ts";

export interface TournamentRow {
  id: number;
  title: string;
  starts_on: string;
  ends_on: string;
  announcement: string;
  venue: string;
  status: string;
  courts_count: number;
  one_game_minutes: number;
  best_of_3_minutes: number;
  changeover_minutes: number;
  max_entries_per_student: number | null;
  draw_seed: number | null;
  created_by: number;
  created_at: string;
  updated_at: string;
}

interface CategoryRow {
  id: number;
  tournament_id: number;
  category: string;
  enabled: number;
  entry_cap: number | null;
  registration_deadline: string | null;
}

interface EntryRow {
  id: number;
  tournament_id: number;
  category: string;
  registrant_id: number;
  partner_id: number | null;
  registrant_student_id: string;
  partner_student_id: string | null;
  created_at: string;
}

interface UserSummary {
  id: number;
  student_id: string;
  name: string;
  gender: string;
  role: string;
  status: string;
}

const TOURNAMENT_COLUMNS =
  "id, title, starts_on, ends_on, announcement, venue, status, courts_count, one_game_minutes, best_of_3_minutes, changeover_minutes, max_entries_per_student, draw_seed, created_by, created_at, updated_at";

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

export function parsePositiveIntParam(
  params: Record<string, string | string[] | undefined>,
  key: string,
): number | null {
  const raw = params[key];
  if (typeof raw !== "string" || !/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : null;
}

export async function loadTournament(
  env: { DB: D1Database },
  id: number,
): Promise<TournamentRow | null> {
  return env.DB.prepare(
    `SELECT ${TOURNAMENT_COLUMNS} FROM tournaments WHERE id = ?`,
  )
    .bind(id)
    .first<TournamentRow>();
}

async function getUserById(
  env: { DB: D1Database },
  id: number,
): Promise<UserSummary | null> {
  return env.DB.prepare(
    "SELECT id, student_id, name, gender, role, status FROM users WHERE id = ?",
  )
    .bind(id)
    .first<UserSummary>();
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

async function insertAudit(
  env: { DB: D1Database },
  actor: AuthenticatedUser,
  action: string,
  targetId: number,
  targetStudentId: string,
  reason: string | null,
): Promise<void> {
  await env.DB.prepare(
    "INSERT INTO audit_log (actor_id, actor_student_id, action, target_id, target_student_id, reason) VALUES (?, ?, ?, ?, ?, ?)",
  )
    .bind(actor.id, actor.student_id, action, targetId, targetStudentId, reason)
    .run();
}

function registrationStatusFor(
  tournament: TournamentRow,
  categoryRow: CategoryRow,
  entryCount: number,
  now: Date,
): string {
  if (categoryRow.enabled !== 1) return "disabled";
  if (tournament.status !== "registration_open") return "closed";
  if (
    categoryRow.registration_deadline !== null &&
    now.toISOString() > categoryRow.registration_deadline
  ) {
    return "closed";
  }
  if (categoryRow.entry_cap !== null && entryCount >= categoryRow.entry_cap) {
    return "full";
  }
  return "open";
}

export interface TournamentCategorySummary {
  category: Category;
  enabled: boolean;
  entry_cap: number | null;
  registration_deadline: string | null;
  entry_count: number;
  registration_status: string;
}

export interface TournamentFixtureSummary {
  id: number;
  category: string;
  round_no: number;
  round_label: string;
  position: number;
  is_third_place: boolean;
  format: string;
  status: string;
  court: number | null;
  estimated_start: string | null;
  winner_team: number | null;
  referee_id: number | null;
  team1: { user_id: number; student_id: string; name: string }[];
  team2: { user_id: number; student_id: string; name: string }[];
  team1_source: { fixture_id: number; outcome: string; label: string } | null;
  team2_source: { fixture_id: number; outcome: string; label: string } | null;
}

export interface TournamentDetail {
  tournament: TournamentRow;
  categories: TournamentCategorySummary[];
  fixtures: TournamentFixtureSummary[];
  myEntries: {
    id: number;
    category: string;
    role: "registrant" | "partner";
    partner: { id: number; student_id: string; name: string } | null;
    registrant: { id: number; student_id: string; name: string };
  }[];
}

export async function getTournamentDetail(
  env: { DB: D1Database },
  tournament: TournamentRow,
  viewerId: number | null,
  now: Date = new Date(),
): Promise<TournamentDetail> {
  const categoryRows = (
    await env.DB.prepare(
      "SELECT id, tournament_id, category, enabled, entry_cap, registration_deadline " +
        "FROM tournament_categories WHERE tournament_id = ?",
    )
      .bind(tournament.id)
      .all<CategoryRow>()
  ).results;

  const countRows = (
    await env.DB.prepare(
      "SELECT category, COUNT(*) AS n FROM tournament_entries WHERE tournament_id = ? GROUP BY category",
    )
      .bind(tournament.id)
      .all<{ category: string; n: number }>()
  ).results;
  const countByCategory = new Map(countRows.map((r) => [r.category, r.n]));

  const categories: TournamentCategorySummary[] = CATEGORIES.flatMap((category) => {
    const row = categoryRows.find((r) => r.category === category);
    if (!row) return [];
    const entryCount = countByCategory.get(category) ?? 0;
    return [
      {
        category,
        enabled: row.enabled === 1,
        entry_cap: row.entry_cap,
        registration_deadline: row.registration_deadline,
        entry_count: entryCount,
        registration_status: registrationStatusFor(tournament, row, entryCount, now),
      },
    ];
  });

  // Fixtures (drawn in Epic 6; empty until then).
  interface FixtureRow {
    id: number;
    category: string;
    round_no: number;
    round_label: string;
    position: number;
    is_third_place: number;
    format: string;
    status: string;
    court: number | null;
    estimated_start: string | null;
    winner_team: number | null;
    referee_id: number | null;
    team1_source_fixture_id: number | null;
    team1_source_outcome: string | null;
    team2_source_fixture_id: number | null;
    team2_source_outcome: string | null;
  }
  const fixtureRows = (
    await env.DB.prepare(
      "SELECT id, category, round_no, round_label, position, is_third_place, format, status, court, estimated_start, winner_team, referee_id, " +
        "team1_source_fixture_id, team1_source_outcome, team2_source_fixture_id, team2_source_outcome " +
        "FROM fixtures WHERE tournament_id = ? ORDER BY category ASC, round_no ASC, position ASC",
    )
      .bind(tournament.id)
      .all<FixtureRow>()
  ).results;

  const fixtureById = new Map(fixtureRows.map((f) => [f.id, f]));
  const participantRows = fixtureRows.length
    ? (
        await env.DB.prepare(
          "SELECT fp.fixture_id, fp.user_id, fp.team, u.student_id, u.name " +
            "FROM fixture_participants fp JOIN users u ON u.id = fp.user_id " +
            "WHERE fp.fixture_id IN (SELECT id FROM fixtures WHERE tournament_id = ?) ORDER BY fp.fixture_id ASC, fp.team ASC, fp.rowid ASC",
        )
          .bind(tournament.id)
          .all<{
            fixture_id: number;
            user_id: number;
            team: number;
            student_id: string;
            name: string;
          }>()
      ).results
    : [];
  const participantsByFixture = new Map<
    number,
    { team1: TournamentFixtureSummary["team1"]; team2: TournamentFixtureSummary["team2"] }
  >();
  for (const p of participantRows) {
    const entry = participantsByFixture.get(p.fixture_id) ?? { team1: [], team2: [] };
    entry[p.team === 1 ? "team1" : "team2"].push({
      user_id: p.user_id,
      student_id: p.student_id,
      name: p.name,
    });
    participantsByFixture.set(p.fixture_id, entry);
  }

  const sourceLabel = (
    fixtureId: number | null,
    outcome: string | null,
  ): TournamentFixtureSummary["team1_source"] => {
    if (fixtureId === null || outcome === null) return null;
    const source = fixtureById.get(fixtureId);
    return {
      fixture_id: fixtureId,
      outcome,
      label: source ? `${source.round_label} ${outcome}` : outcome,
    };
  };

  const fixtures: TournamentFixtureSummary[] = fixtureRows.map((f) => ({
    id: f.id,
    category: f.category,
    round_no: f.round_no,
    round_label: f.round_label,
    position: f.position,
    is_third_place: f.is_third_place === 1,
    format: f.format,
    status: f.status,
    court: f.court,
    estimated_start: f.estimated_start,
    winner_team: f.winner_team,
    referee_id: f.referee_id,
    team1: participantsByFixture.get(f.id)?.team1 ?? [],
    team2: participantsByFixture.get(f.id)?.team2 ?? [],
    team1_source: sourceLabel(f.team1_source_fixture_id, f.team1_source_outcome),
    team2_source: sourceLabel(f.team2_source_fixture_id, f.team2_source_outcome),
  }));

  let myEntries: TournamentDetail["myEntries"] = [];
  if (viewerId !== null) {
    const rows = (
      await env.DB.prepare(
        "SELECT id, category, registrant_id, partner_id FROM tournament_entries " +
          "WHERE tournament_id = ? AND (registrant_id = ? OR partner_id = ?) ORDER BY category ASC, id ASC",
      )
        .bind(tournament.id, viewerId, viewerId)
        .all<{
          id: number;
          category: string;
          registrant_id: number;
          partner_id: number | null;
        }>()
    ).results;
    myEntries = [];
    for (const row of rows) {
      const registrant = await getUserById(env, row.registrant_id);
      const partner = row.partner_id ? await getUserById(env, row.partner_id) : null;
      myEntries.push({
        id: row.id,
        category: row.category,
        role: row.registrant_id === viewerId ? "registrant" : "partner",
        registrant: {
          id: row.registrant_id,
          student_id: registrant?.student_id ?? "",
          name: registrant?.name ?? "",
        },
        partner: partner
          ? { id: partner.id, student_id: partner.student_id, name: partner.name }
          : null,
      });
    }
  }

  return { tournament, categories, fixtures, myEntries };
}

async function tournamentSummaries(
  env: { DB: D1Database },
  rows: TournamentRow[],
  now: Date,
): Promise<unknown[]> {
  const out = [];
  for (const tournament of rows) {
    const detail = await getTournamentDetail(env, tournament, null, now);
    out.push({ tournament, categories: detail.categories });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Create / list / status transitions
// ---------------------------------------------------------------------------

function isValidDateOnly(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
  );
}

interface CreateTournamentData {
  title: string;
  startsOn: string;
  endsOn: string;
  announcement: string;
  venue: string;
  courtsCount: number;
  oneGameMinutes: number;
  bestOfThreeMinutes: number;
  changeoverMinutes: number;
  maxEntriesPerStudent: number | null;
  categories: {
    category: Category;
    entryCap: number | null;
    registrationDeadline: string | null;
  }[];
}

function parseCreateTournamentBody(
  value: unknown,
): { ok: true; data: CreateTournamentData } | { ok: false; message: string } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, message: "Request body must be a JSON object." };
  }
  const f = value as Record<string, unknown>;
  const allowed = new Set([
    "title",
    "startsOn",
    "endsOn",
    "announcement",
    "venue",
    "courtsCount",
    "oneGameMinutes",
    "bestOfThreeMinutes",
    "changeoverMinutes",
    "maxEntriesPerStudent",
    "categories",
  ]);
  const unexpected = Object.keys(f).filter((k) => !allowed.has(k));
  if (unexpected.length > 0) {
    return { ok: false, message: `Unexpected field(s): ${unexpected.join(", ")}.` };
  }

  const title = typeof f.title === "string" ? f.title.trim() : "";
  if (title.length === 0 || title.length > 200) {
    return { ok: false, message: "title is required (1-200 characters)." };
  }
  if (
    typeof f.startsOn !== "string" ||
    !isValidDateOnly(f.startsOn) ||
    typeof f.endsOn !== "string" ||
    !isValidDateOnly(f.endsOn)
  ) {
    return { ok: false, message: "startsOn and endsOn must be YYYY-MM-DD dates." };
  }
  if (f.endsOn < f.startsOn) {
    return { ok: false, message: "endsOn must be on or after startsOn." };
  }
  const announcement = f.announcement === undefined ? "" : f.announcement;
  if (typeof announcement !== "string" || announcement.length > 5000) {
    return { ok: false, message: "announcement must be a string up to 5000 characters." };
  }
  const venue = f.venue === undefined ? "" : f.venue;
  if (typeof venue !== "string" || venue.length > 200) {
    return { ok: false, message: "venue must be a string up to 200 characters." };
  }

  const intField = (
    raw: unknown,
    label: string,
    fallback: number,
    min: number,
    max: number,
  ): number | string => {
    if (raw === undefined) return fallback;
    if (typeof raw !== "number" || !Number.isInteger(raw) || raw < min || raw > max) {
      return `${label} must be an integer ${min}-${max}.`;
    }
    return raw;
  };
  const courtsCount = intField(f.courtsCount, "courtsCount", 3, 1, 20);
  if (typeof courtsCount === "string") return { ok: false, message: courtsCount };
  const oneGameMinutes = intField(f.oneGameMinutes, "oneGameMinutes", 20, 5, 240);
  if (typeof oneGameMinutes === "string") return { ok: false, message: oneGameMinutes };
  const bestOfThreeMinutes = intField(
    f.bestOfThreeMinutes,
    "bestOfThreeMinutes",
    60,
    10,
    480,
  );
  if (typeof bestOfThreeMinutes === "string") return { ok: false, message: bestOfThreeMinutes };
  const changeoverMinutes = intField(f.changeoverMinutes, "changeoverMinutes", 5, 0, 60);
  if (typeof changeoverMinutes === "string") return { ok: false, message: changeoverMinutes };

  let maxEntriesPerStudent: number | null = null;
  if (f.maxEntriesPerStudent !== undefined && f.maxEntriesPerStudent !== null) {
    if (
      typeof f.maxEntriesPerStudent !== "number" ||
      !Number.isInteger(f.maxEntriesPerStudent) ||
      f.maxEntriesPerStudent < 1
    ) {
      return { ok: false, message: "maxEntriesPerStudent must be a positive integer or null." };
    }
    maxEntriesPerStudent = f.maxEntriesPerStudent;
  }

  if (!Array.isArray(f.categories) || f.categories.length === 0 || f.categories.length > 5) {
    return { ok: false, message: "categories must list 1-5 categories." };
  }
  const categories: CreateTournamentData["categories"] = [];
  const seen = new Set<string>();
  for (const rawCategory of f.categories) {
    if (typeof rawCategory !== "object" || rawCategory === null || Array.isArray(rawCategory)) {
      return { ok: false, message: "Each category must be an object." };
    }
    const c = rawCategory as Record<string, unknown>;
    const catUnexpected = Object.keys(c).filter(
      (k) => k !== "category" && k !== "entryCap" && k !== "registrationDeadline",
    );
    if (catUnexpected.length > 0) {
      return { ok: false, message: `Unexpected category field(s): ${catUnexpected.join(", ")}.` };
    }
    if (!isCategory(c.category)) {
      return { ok: false, message: "Each category must be a valid category." };
    }
    if (seen.has(c.category)) {
      return { ok: false, message: "Categories must be distinct." };
    }
    seen.add(c.category);
    let entryCap: number | null = null;
    if (c.entryCap !== undefined && c.entryCap !== null) {
      if (typeof c.entryCap !== "number" || !Number.isInteger(c.entryCap) || c.entryCap < 1) {
        return { ok: false, message: "entryCap must be a positive integer or null." };
      }
      entryCap = c.entryCap;
    }
    let registrationDeadline: string | null = null;
    if (c.registrationDeadline !== undefined && c.registrationDeadline !== null) {
      if (
        typeof c.registrationDeadline !== "string" ||
        !c.registrationDeadline.includes("T") ||
        Number.isNaN(Date.parse(c.registrationDeadline))
      ) {
        return { ok: false, message: "registrationDeadline must be an ISO datetime." };
      }
      registrationDeadline = new Date(c.registrationDeadline).toISOString();
    }
    categories.push({ category: c.category, entryCap, registrationDeadline });
  }

  return {
    ok: true,
    data: {
      title,
      startsOn: f.startsOn,
      endsOn: f.endsOn,
      announcement,
      venue,
      courtsCount,
      oneGameMinutes,
      bestOfThreeMinutes,
      changeoverMinutes,
      maxEntriesPerStudent,
      categories,
    },
  };
}

export const onRequestCreateTournament: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
}) => {
  const guard = await requireSupervisor(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "validation_error", "Request body must be valid JSON.");
  }
  const parsed = parseCreateTournamentBody(body);
  if (!parsed.ok) {
    return jsonError(400, "validation_error", parsed.message);
  }
  const d = parsed.data;
  const nowIso = new Date().toISOString();

  const created = await env.DB.prepare(
    "INSERT INTO tournaments (title, starts_on, ends_on, announcement, venue, status, courts_count, one_game_minutes, best_of_3_minutes, changeover_minutes, max_entries_per_student, created_by, created_at, updated_at) " +
      "VALUES (?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(
      d.title,
      d.startsOn,
      d.endsOn,
      d.announcement,
      d.venue,
      d.courtsCount,
      d.oneGameMinutes,
      d.bestOfThreeMinutes,
      d.changeoverMinutes,
      d.maxEntriesPerStudent,
      guard.user.id,
      nowIso,
      nowIso,
    )
    .first<{ id: number }>();
  const tournamentId = created!.id;

  await env.DB.batch([
    ...d.categories.map((c) =>
      env.DB.prepare(
        "INSERT INTO tournament_categories (tournament_id, category, enabled, entry_cap, registration_deadline, created_at) VALUES (?, ?, 1, ?, ?, ?)",
      ).bind(tournamentId, c.category, c.entryCap, c.registrationDeadline, nowIso),
    ),
    env.DB.prepare(
      "INSERT INTO audit_log (actor_id, actor_student_id, action, target_id, target_student_id, reason) VALUES (?, ?, 'tournament.create', ?, ?, NULL)",
    ).bind(guard.user.id, guard.user.student_id, tournamentId, `tournament:${tournamentId}`),
  ]);

  const tournament = (await loadTournament(env, tournamentId))!;
  const detail = await getTournamentDetail(env, tournament, guard.user.id);
  return jsonOk({ tournament: detail.tournament, categories: detail.categories, fixtures: detail.fixtures, myEntries: detail.myEntries }, 201);
};

export const onRequestListSupervisorTournaments: PagesFunction<AuthGuardEnv> =
  async ({ request, env }) => {
    const guard = await requireSupervisor(request, env);
    if (!guard.ok) {
      return guard.response;
    }
    const rows = (
      await env.DB.prepare(
        `SELECT ${TOURNAMENT_COLUMNS} FROM tournaments ORDER BY starts_on DESC, id DESC`,
      ).all<TournamentRow>()
    ).results;
    return jsonOk({ tournaments: await tournamentSummaries(env, rows, new Date()) });
  };

export const onRequestListPublicTournaments: PagesFunction<AuthGuardEnv> =
  async ({ request, env }) => {
    const guard = await requireAuthenticatedUser(request, env);
    if (!guard.ok) {
      return guard.response;
    }
    const rows = (
      await env.DB.prepare(
        `SELECT ${TOURNAMENT_COLUMNS} FROM tournaments WHERE status != 'draft' ORDER BY starts_on DESC, id DESC`,
      ).all<TournamentRow>()
    ).results;
    return jsonOk({ tournaments: await tournamentSummaries(env, rows, new Date()) });
  };

export const onRequestGetTournament: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const id = parsePositiveIntParam(params, "id");
  if (id === null) {
    return jsonError(404, "not_found", "Tournament not found.");
  }
  const tournament = await loadTournament(env, id);
  if (!tournament || tournament.status === "draft") {
    return jsonError(404, "not_found", "Tournament not found.");
  }
  const detail = await getTournamentDetail(env, tournament, guard.user.id);
  return jsonOk(detail);
};

export const onRequestGetSupervisorTournament: PagesFunction<AuthGuardEnv> =
  async ({ request, env, params }) => {
    const guard = await requireSupervisor(request, env);
    if (!guard.ok) {
      return guard.response;
    }
    const id = parsePositiveIntParam(params, "id");
    if (id === null) {
      return jsonError(404, "not_found", "Tournament not found.");
    }
    const tournament = await loadTournament(env, id);
    if (!tournament) {
      return jsonError(404, "not_found", "Tournament not found.");
    }
    return jsonOk(await getTournamentDetail(env, tournament, guard.user.id));
  };

export const onRequestUpdateTournament: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireSupervisor(request, env);
  if (!guard.ok) return guard.response;
  const id = parsePositiveIntParam(params, "id");
  if (id === null) return jsonError(404, "not_found", "Tournament not found.");
  const tournament = await loadTournament(env, id);
  if (!tournament) return jsonError(404, "not_found", "Tournament not found.");
  if (!["draft", "registration_open", "closed"].includes(tournament.status)) {
    return jsonError(409, "conflict", `Tournament in status ${tournament.status} cannot be edited.`);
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
  const f = body as Record<string, unknown>;
  const allowed = new Set(["title", "startsOn", "endsOn", "announcement", "venue"]);
  const unexpected = Object.keys(f).filter((k) => !allowed.has(k));
  if (unexpected.length > 0) {
    return jsonError(400, "validation_error", `Unexpected field(s): ${unexpected.join(", ")}.`);
  }
  const title = f.title === undefined ? tournament.title : typeof f.title === "string" ? f.title.trim() : "";
  if (title.length === 0 || title.length > 200) return jsonError(400, "validation_error", "title is required (1-200 characters).");
  const startsOn = f.startsOn === undefined ? tournament.starts_on : f.startsOn;
  const endsOn = f.endsOn === undefined ? tournament.ends_on : f.endsOn;
  if (typeof startsOn !== "string" || !isValidDateOnly(startsOn) || typeof endsOn !== "string" || !isValidDateOnly(endsOn)) {
    return jsonError(400, "validation_error", "startsOn and endsOn must be YYYY-MM-DD dates.");
  }
  if (endsOn < startsOn) return jsonError(400, "validation_error", "endsOn must be on or after startsOn.");
  const announcement = f.announcement === undefined ? tournament.announcement : f.announcement;
  if (typeof announcement !== "string" || announcement.length > 5000) return jsonError(400, "validation_error", "announcement must be a string up to 5000 characters.");
  const venue = f.venue === undefined ? tournament.venue : f.venue;
  if (typeof venue !== "string" || venue.length > 200) return jsonError(400, "validation_error", "venue must be a string up to 200 characters.");
  const nowIso = new Date().toISOString();
  // Status guard in the UPDATE prevents a concurrent status flip winning.
  const result = await env.DB.prepare(
    "UPDATE tournaments SET title = ?, starts_on = ?, ends_on = ?, announcement = ?, venue = ?, updated_at = ? WHERE id = ? AND status IN ('draft', 'registration_open', 'closed')",
  ).bind(title, startsOn, endsOn, announcement, venue, nowIso, id).run();
  if (result.meta.changes === 0) {
    return jsonError(409, "conflict", "Tournament status changed; reload before editing.");
  }
  await env.DB.prepare(
    "INSERT INTO audit_log (actor_id, actor_student_id, action, target_id, target_student_id, reason) VALUES (?, ?, 'tournament.update', ?, ?, NULL)",
  ).bind(guard.user.id, guard.user.student_id, id, `tournament:${id}`).run();
  const updated = (await loadTournament(env, id))!;
  return jsonOk(await getTournamentDetail(env, updated, guard.user.id));
};

export const onRequestDeleteTournament: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireSupervisor(request, env);
  if (!guard.ok) return guard.response;
  const id = parsePositiveIntParam(params, "id");
  if (id === null) return jsonError(404, "not_found", "Tournament not found.");
  const tournament = await loadTournament(env, id);
  if (!tournament) return jsonError(404, "not_found", "Tournament not found.");
  if (tournament.status !== "draft") {
    return jsonError(409, "conflict", "Only draft tournaments can be deleted.");
  }
  const deps = await env.DB.prepare(
    "SELECT (SELECT COUNT(*) FROM tournament_entries WHERE tournament_id = ?) + (SELECT COUNT(*) FROM fixtures WHERE tournament_id = ?) AS n",
  ).bind(id, id).first<{ n: number }>();
  if ((deps?.n ?? 0) > 0) {
    return jsonError(409, "conflict", "Tournament has entries or fixtures and cannot be deleted.");
  }
  const guardedDraft =
    "EXISTS (SELECT 1 FROM tournaments t WHERE t.id = ? AND t.status = 'draft' " +
    "AND NOT EXISTS (SELECT 1 FROM tournament_entries e WHERE e.tournament_id = t.id) " +
    "AND NOT EXISTS (SELECT 1 FROM fixtures f WHERE f.tournament_id = t.id))";
  const results = await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO audit_log (actor_id, actor_student_id, action, target_id, target_student_id, reason) " +
        `SELECT ?, ?, 'tournament.delete', ?, ?, NULL WHERE ${guardedDraft}`,
    ).bind(guard.user.id, guard.user.student_id, id, `tournament:${id}`, id),
    env.DB.prepare(
      "DELETE FROM tournaments WHERE id = ? AND status = 'draft' " +
        "AND NOT EXISTS (SELECT 1 FROM tournament_entries WHERE tournament_id = tournaments.id) " +
        "AND NOT EXISTS (SELECT 1 FROM fixtures WHERE tournament_id = tournaments.id)",
    ).bind(id),
  ]);
  if ((results[1]?.meta.changes ?? 0) === 0) {
    return jsonError(409, "conflict", "Tournament status changed or it cannot be deleted.");
  }
  return jsonOk({ ok: true, removedId: id });
};

async function transitionStatus(
  request: Request,
  env: AuthGuardEnv,
  params: Record<string, string | string[] | undefined>,
  fromStatus: string,
  toStatus: string,
  action: string,
): Promise<Response> {
  const guard = await requireSupervisor(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const id = parsePositiveIntParam(params, "id");
  if (id === null) {
    return jsonError(404, "not_found", "Tournament not found.");
  }
  const tournament = await loadTournament(env, id);
  if (!tournament) {
    return jsonError(404, "not_found", "Tournament not found.");
  }
  if (tournament.status !== fromStatus) {
    return jsonError(
      409,
      "conflict",
      `Tournament must be ${fromStatus} for this action (currently ${tournament.status}).`,
    );
  }
  const nowIso = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(
      "UPDATE tournaments SET status = ?, updated_at = ? WHERE id = ?",
    ).bind(toStatus, nowIso, id),
    env.DB.prepare(
      "INSERT INTO audit_log (actor_id, actor_student_id, action, target_id, target_student_id, reason) VALUES (?, ?, ?, ?, ?, NULL)",
    ).bind(guard.user.id, guard.user.student_id, action, id, `tournament:${id}`),
  ]);
  const updated = (await loadTournament(env, id))!;
  const detail = await getTournamentDetail(env, updated, guard.user.id);
  return jsonOk(detail);
}

export const onRequestOpenRegistration: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) =>
  transitionStatus(request, env, params, "draft", "registration_open", "tournament.registration_open");

export const onRequestCloseRegistration: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) =>
  transitionStatus(request, env, params, "registration_open", "closed", "tournament.registration_close");

// ---------------------------------------------------------------------------
// Registration / withdrawals
// ---------------------------------------------------------------------------

export const onRequestRegisterTournament: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const actor = guard.user;
  const tournamentId = parsePositiveIntParam(params, "id");
  if (tournamentId === null) {
    return jsonError(404, "not_found", "Tournament not found.");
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
    (k) => k !== "category" && k !== "partnerStudentId",
  );
  if (unexpected.length > 0) {
    return jsonError(
      400,
      "validation_error",
      `Unexpected field(s): ${unexpected.join(", ")}.`,
    );
  }
  if (!isCategory(fields.category)) {
    return jsonError(400, "validation_error", "category is invalid.");
  }
  const category: Category = fields.category;
  const partnerStudentId =
    fields.partnerStudentId === undefined || fields.partnerStudentId === null
      ? null
      : fields.partnerStudentId;
  if (
    partnerStudentId !== null &&
    (typeof partnerStudentId !== "string" || !isValidStudentId(partnerStudentId))
  ) {
    return jsonError(400, "validation_error", "partnerStudentId is invalid.");
  }

  const tournament = await loadTournament(env, tournamentId);
  if (!tournament) {
    return jsonError(404, "not_found", "Tournament not found.");
  }
  if (tournament.status !== "registration_open") {
    return jsonError(409, "conflict", "Registration is not open for this tournament.");
  }
  const categoryRow = await env.DB.prepare(
    "SELECT id, tournament_id, category, enabled, entry_cap, registration_deadline FROM tournament_categories WHERE tournament_id = ? AND category = ?",
  )
    .bind(tournamentId, category)
    .first<CategoryRow>();
  if (!categoryRow || categoryRow.enabled !== 1) {
    return jsonError(400, "validation_error", "Category is not enabled for this tournament.");
  }
  const now = new Date();
  if (
    categoryRow.registration_deadline !== null &&
    now.toISOString() > categoryRow.registration_deadline
  ) {
    return jsonError(409, "conflict", "Registration deadline has passed.");
  }

  const format = CATEGORY_FORMAT[category];
  let partner: UserSummary | null = null;
  if (format === "singles") {
    if (partnerStudentId !== null) {
      return jsonError(400, "validation_error", "Singles categories do not take a partner.");
    }
    if (!isGenderAllowedInCategory(actor.gender as "male" | "female", category)) {
      return jsonError(
        400,
        "validation_error",
        "Your gender is not eligible for this category.",
      );
    }
  } else {
    if (partnerStudentId === null) {
      return jsonError(400, "validation_error", "Doubles categories require a partner.");
    }
    partner = await getUserByStudentId(env, partnerStudentId);
    if (!partner) {
      return jsonError(400, "validation_error", "Partner student_id was not found.");
    }
    if (partner.id === actor.id) {
      return jsonError(400, "validation_error", "Partner must be a different student.");
    }
    if (partner.status !== "active") {
      return jsonError(400, "validation_error", "Partner account is not active.");
    }
    const teamResult = categoryForTeam("doubles", [
      { id: actor.id, gender: actor.gender as "male" | "female" },
      { id: partner.id, gender: partner.gender as "male" | "female" },
    ]);
    if (!teamResult.ok) {
      return jsonError(400, "validation_error", teamResult.message);
    }
    if (teamResult.category !== category) {
      return jsonError(
        400,
        "validation_error",
        "You and your partner do not form this category.",
      );
    }
  }

  if (categoryRow.entry_cap !== null) {
    const countRow = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM tournament_entries WHERE tournament_id = ? AND category = ?",
    )
      .bind(tournamentId, category)
      .first<{ n: number }>();
    if ((countRow?.n ?? 0) >= categoryRow.entry_cap) {
      return jsonError(409, "conflict", "This category is full.");
    }
  }

  if (tournament.max_entries_per_student !== null) {
    const countRow = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM tournament_entries WHERE tournament_id = ? AND (registrant_id = ? OR partner_id = ?)",
    )
      .bind(tournamentId, actor.id, actor.id)
      .first<{ n: number }>();
    if ((countRow?.n ?? 0) >= tournament.max_entries_per_student) {
      return jsonError(
        409,
        "conflict",
        "You have reached the maximum entries for this tournament.",
      );
    }
  }

  const already = await env.DB.prepare(
    "SELECT id FROM tournament_entries WHERE tournament_id = ? AND category = ? AND (registrant_id = ? OR partner_id = ?)",
  )
    .bind(tournamentId, category, actor.id, actor.id)
    .first<{ id: number }>();
  if (already) {
    return jsonError(409, "conflict", "You are already entered in this category.");
  }

  const nowIso = now.toISOString();
  const partnerForDb = format === "doubles" ? partner : null;
  let created: { id: number } | null;
  try {
    created = await env.DB.prepare(
      "INSERT INTO tournament_entries (tournament_id, category, registrant_id, partner_id, registrant_student_id, partner_student_id, created_at) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id",
    )
      .bind(
        tournamentId,
        category,
        actor.id,
        partnerForDb?.id ?? null,
        actor.student_id,
        partnerForDb?.student_id ?? null,
        nowIso,
      )
      .first<{ id: number }>();
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("UNIQUE")) {
      return jsonError(409, "conflict", "You are already entered in this category.");
    }
    throw error;
  }
  if (!created) {
    console.error("tournament_registration_failed");
    return jsonError(500, "internal_error", "Registration failed. Please try again.");
  }

  if (partnerForDb) {
    // Notification-only: partner acceptance is NOT required (PRD §6.2).
    await createNotifications(env, [partnerForDb.id], "tournament_registration", {
      tournamentId,
      category,
      registrantStudentId: actor.student_id,
    });
  }

  return jsonOk(
    {
      entry: {
        id: created.id,
        category,
        registrant: { id: actor.id, student_id: actor.student_id, name: actor.name },
        partner: partnerForDb
          ? {
              id: partnerForDb.id,
              student_id: partnerForDb.student_id,
              name: partnerForDb.name,
            }
          : null,
      },
    },
    201,
  );
}

async function loadEntry(
  env: { DB: D1Database },
  tournamentId: number,
  entryId: number,
): Promise<EntryRow | null> {
  return env.DB.prepare(
    "SELECT id, tournament_id, category, registrant_id, partner_id, registrant_student_id, partner_student_id, created_at " +
      "FROM tournament_entries WHERE id = ? AND tournament_id = ?",
  )
    .bind(entryId, tournamentId)
    .first<EntryRow>();
}

function entryWithdrawableStatus(status: string): boolean {
  return status === "draft" || status === "registration_open" || status === "closed";
}

export const onRequestWithdrawPartner: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const tournamentId = parsePositiveIntParam(params, "id");
  const entryId = parsePositiveIntParam(params, "entryId");
  if (tournamentId === null || entryId === null) {
    return jsonError(404, "not_found", "Entry not found.");
  }
  const entry = await loadEntry(env, tournamentId, entryId);
  if (!entry) {
    return jsonError(404, "not_found", "Entry not found.");
  }
  if (entry.partner_id !== guard.user.id) {
    return jsonError(403, "forbidden", "Only the named partner can withdraw from this entry.");
  }
  const tournament = await loadTournament(env, tournamentId);
  if (!tournament || !entryWithdrawableStatus(tournament.status)) {
    return jsonError(409, "conflict", "Entries can no longer be withdrawn.");
  }
  await env.DB.prepare("DELETE FROM tournament_entries WHERE id = ?").bind(entryId).run();
  await createNotifications(env, [entry.registrant_id], "tournament_partner_withdrawn", {
    tournamentId,
    category: entry.category,
    entryId,
  });
  return jsonOk({ ok: true, removedEntryId: entryId });
};

export const onRequestWithdrawEntry: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const tournamentId = parsePositiveIntParam(params, "id");
  const entryId = parsePositiveIntParam(params, "entryId");
  if (tournamentId === null || entryId === null) {
    return jsonError(404, "not_found", "Entry not found.");
  }
  const entry = await loadEntry(env, tournamentId, entryId);
  if (!entry) {
    return jsonError(404, "not_found", "Entry not found.");
  }
  if (entry.registrant_id !== guard.user.id) {
    return jsonError(403, "forbidden", "Only the registrant can withdraw this entry.");
  }
  const tournament = await loadTournament(env, tournamentId);
  if (!tournament || !entryWithdrawableStatus(tournament.status)) {
    return jsonError(409, "conflict", "Entries can no longer be withdrawn.");
  }
  await env.DB.prepare("DELETE FROM tournament_entries WHERE id = ?").bind(entryId).run();
  if (entry.partner_id) {
    await createNotifications(env, [entry.partner_id], "tournament_entry_withdrawn", {
      tournamentId,
      category: entry.category,
      entryId,
    });
  }
  return jsonOk({ ok: true, removedEntryId: entryId });
};

// ---------------------------------------------------------------------------
// Supervisor registrations view + manual removal (T-504)
// ---------------------------------------------------------------------------

export const onRequestSupervisorEntries: PagesFunction<AuthGuardEnv> = async ({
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

  const categoryRows = (
    await env.DB.prepare(
      "SELECT id, tournament_id, category, enabled, entry_cap, registration_deadline FROM tournament_categories WHERE tournament_id = ?",
    )
      .bind(tournamentId)
      .all<CategoryRow>()
  ).results;
  const entries = (
    await env.DB.prepare(
      "SELECT id, tournament_id, category, registrant_id, partner_id, registrant_student_id, partner_student_id, created_at " +
        "FROM tournament_entries WHERE tournament_id = ? ORDER BY created_at ASC, id ASC",
    )
      .bind(tournamentId)
      .all<EntryRow>()
  ).results;

  const userIds = new Set<number>();
  for (const e of entries) {
    userIds.add(e.registrant_id);
    if (e.partner_id) userIds.add(e.partner_id);
  }
  const usersById = new Map<number, UserSummary>();
  for (const userId of userIds) {
    const user = await getUserById(env, userId);
    if (user) usersById.set(userId, user);
  }

  const slotCounts = new Map<string, number>();
  for (const e of entries) {
    for (const uid of [e.registrant_id, e.partner_id]) {
      if (uid) slotCounts.set(`${e.category}|${uid}`, (slotCounts.get(`${e.category}|${uid}`) ?? 0) + 1);
    }
  }
  const totalByUser = new Map<number, number>();
  for (const e of entries) {
    for (const uid of [e.registrant_id, e.partner_id]) {
      if (uid) totalByUser.set(uid, (totalByUser.get(uid) ?? 0) + 1);
    }
  }

  const summarizeUser = (id: number | null) => {
    if (id === null) return null;
    const user = usersById.get(id);
    return user
      ? { id: user.id, student_id: user.student_id, name: user.name, status: user.status }
      : { id, student_id: "", name: "", status: "missing" };
  };

  const categories = CATEGORIES.flatMap((category) => {
    const row = categoryRows.find((r) => r.category === category);
    if (!row) return [];
    const catEntries = entries.filter((e) => e.category === category);
    return [
      {
        category,
        enabled: row.enabled === 1,
        entry_cap: row.entry_cap,
        registration_deadline: row.registration_deadline,
        entry_count: catEntries.length,
        entries: catEntries.map((entry) => {
          const flags: string[] = [];
          const registrant = usersById.get(entry.registrant_id);
          const partner = entry.partner_id ? usersById.get(entry.partner_id) : null;
          if (!registrant) flags.push("registrant_missing_account");
          else if (registrant.status !== "active") flags.push("registrant_inactive");
          if (CATEGORY_FORMAT[category] === "doubles" && !entry.partner_id) {
            flags.push("partner_missing");
          }
          if (partner && partner.status !== "active") flags.push("partner_inactive");
          if (!partner && entry.partner_id) flags.push("partner_missing_account");
          if ((slotCounts.get(`${category}|${entry.registrant_id}`) ?? 0) > 1) flags.push("duplicate_slot");
          if (entry.partner_id && (slotCounts.get(`${category}|${entry.partner_id}`) ?? 0) > 1) flags.push("duplicate_slot");
          if (row.entry_cap !== null && catEntries.length > row.entry_cap) flags.push("over_cap");
          if (
            tournament.max_entries_per_student !== null &&
            [entry.registrant_id, entry.partner_id].some(
              (uid) => uid && (totalByUser.get(uid) ?? 0) > tournament.max_entries_per_student!,
            )
          ) {
            flags.push("max_entries_exceeded");
          }
          return {
            id: entry.id,
            registrant: summarizeUser(entry.registrant_id),
            partner: summarizeUser(entry.partner_id),
            flags: [...new Set(flags)],
            created_at: entry.created_at,
          };
        }),
      },
    ];
  });

  return jsonOk({
    tournament: { id: tournament.id, title: tournament.title, status: tournament.status },
    categories,
  });
};

export const onRequestRemoveEntry: PagesFunction<AuthGuardEnv> = async ({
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
  const unexpected = Object.keys(fields).filter((k) => k !== "entryId");
  if (unexpected.length > 0) {
    return jsonError(
      400,
      "validation_error",
      `Unexpected field(s): ${unexpected.join(", ")}.`,
    );
  }
  const entryId = fields.entryId;
  if (typeof entryId !== "number" || !Number.isInteger(entryId) || entryId <= 0) {
    return jsonError(400, "validation_error", "entryId must be a positive integer.");
  }

  const tournament = await loadTournament(env, tournamentId);
  if (!tournament) {
    return jsonError(404, "not_found", "Tournament not found.");
  }
  const entry = await loadEntry(env, tournamentId, entryId);
  if (!entry) {
    return jsonError(404, "not_found", "Entry not found.");
  }
  if (!entryWithdrawableStatus(tournament.status)) {
    return jsonError(409, "conflict", "Entries can no longer be removed.");
  }

  await env.DB.prepare("DELETE FROM tournament_entries WHERE id = ?").bind(entryId).run();
  await insertAudit(
    env,
    guard.user,
    "tournament.entry_remove",
    entryId,
    entry.registrant_student_id,
    null,
  );
  await createNotifications(
    env,
    [entry.registrant_id, entry.partner_id].filter((id): id is number => id !== null),
    "tournament_entry_removed",
    { tournamentId, category: entry.category, entryId },
  );
  return jsonOk({ ok: true, removedEntryId: entryId });
};

// ---------------------------------------------------------------------------
// Public teasers for the guest home page (DESIGN.md §4): upcoming/live
// tournament summaries plus recent completed tournaments with champions.
// No entries, fixtures, or scores beyond placements are exposed.
// ---------------------------------------------------------------------------

export const onRequestListPublicTeasers: PagesFunction<{ DB: D1Database }> =
  async ({ env }) => {
    const teaserFor = async (tournament: TournamentRow) => {
      const categoryRows = (
        await env.DB.prepare(
          "SELECT category FROM tournament_categories WHERE tournament_id = ? AND enabled = 1 ORDER BY category ASC",
        )
          .bind(tournament.id)
          .all<{ category: string }>()
      ).results;
      const champions: {
        category: string;
        champion: string;
        runnerUp: string;
        thirdPlace: string | null;
      }[] = [];

      if (tournament.status === "completed") {
        const finals = (
          await env.DB.prepare(
            "SELECT id, category, is_third_place, winner_team FROM fixtures WHERE tournament_id = ? AND (round_label = 'Final' OR is_third_place = 1)",
          )
            .bind(tournament.id)
            .all<{
              id: number;
              category: string;
              is_third_place: number;
              winner_team: number | null;
            }>()
        ).results;
        const byCategory = new Map<string, { champion: string; runnerUp: string; thirdPlace: string | null }>();
        for (const fixture of finals) {
          if (fixture.winner_team === null) continue;
          const players = (
            await env.DB.prepare(
              "SELECT fp.team, u.name FROM fixture_participants fp JOIN users u ON u.id = fp.user_id WHERE fp.fixture_id = ? ORDER BY fp.team ASC, fp.rowid ASC",
            )
              .bind(fixture.id)
              .all<{ team: number; name: string }>()
          ).results;
          const names = (team: number) =>
            players.filter((p) => p.team === team).map((p) => p.name).join(" + ");
          const entry = byCategory.get(fixture.category) ?? {
            champion: "",
            runnerUp: "",
            thirdPlace: null,
          };
          if (fixture.is_third_place === 1) {
            entry.thirdPlace = names(fixture.winner_team);
          } else {
            entry.champion = names(fixture.winner_team);
            entry.runnerUp = names(fixture.winner_team === 1 ? 2 : 1);
          }
          byCategory.set(fixture.category, entry);
        }
        for (const [category, entry] of byCategory) {
          if (entry.champion) champions.push({ category, ...entry });
        }
      }

      return {
        id: tournament.id,
        title: tournament.title,
        starts_on: tournament.starts_on,
        ends_on: tournament.ends_on,
        venue: tournament.venue,
        status: tournament.status,
        announcement: tournament.announcement,
        categories: categoryRows.map((r) => r.category),
        champions,
      };
    };

    const upcomingRows = (
      await env.DB.prepare(
        `SELECT ${TOURNAMENT_COLUMNS} FROM tournaments WHERE status IN ('registration_open', 'published', 'live') ORDER BY starts_on ASC, id ASC LIMIT 3`,
      ).all<TournamentRow>()
    ).results;
    const pastRows = (
      await env.DB.prepare(
        `SELECT ${TOURNAMENT_COLUMNS} FROM tournaments WHERE status = 'completed' ORDER BY starts_on DESC, id DESC LIMIT 3`,
      ).all<TournamentRow>()
    ).results;

    return jsonOk({
      upcoming: await Promise.all(upcomingRows.map(teaserFor)),
      past: await Promise.all(pastRows.map(teaserFor)),
    });
  };
