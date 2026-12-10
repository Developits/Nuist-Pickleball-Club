import { isValidStudentId } from "../../src/lib/studentId.ts";
import {
  requireSupervisor,
  type AuthGuardEnv,
  type AuthenticatedUser,
} from "./authGuard.ts";

export type UserManagementAction = "ban" | "unban" | "remove" | "promote";

export interface SupervisorUserSummary extends AuthenticatedUser {
  created_at: string;
}

const AUDIT_ACTION: Record<UserManagementAction, string> = {
  ban: "user.ban",
  unban: "user.unban",
  remove: "user.remove",
  promote: "user.promote",
};

const SUMMARY_COLUMNS =
  "id, student_id, name, gender, role, status, created_at";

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

// ---------------------------------------------------------------------------
// GET /api/supervisor/users?search=&limit=&offset=
// ---------------------------------------------------------------------------

export type ListQuery =
  | { ok: true; search: string | null; limit: number; offset: number }
  | { ok: false; message: string };

export function parseListQuery(params: URLSearchParams): ListQuery {
  const limitRaw = params.get("limit");
  let limit = 50;
  if (limitRaw !== null) {
    if (!/^\d+$/.test(limitRaw)) {
      return { ok: false, message: "limit must be an integer 1-100." };
    }
    limit = Number(limitRaw);
    if (limit < 1 || limit > 100) {
      return { ok: false, message: "limit must be an integer 1-100." };
    }
  }

  const offsetRaw = params.get("offset");
  let offset = 0;
  if (offsetRaw !== null) {
    if (!/^\d+$/.test(offsetRaw)) {
      return { ok: false, message: "offset must be a non-negative integer." };
    }
    offset = Number(offsetRaw);
  }

  const search = params.get("search")?.trim() ?? "";
  if (search.length > 100) {
    return { ok: false, message: "search must be at most 100 characters." };
  }

  return { ok: true, search: search === "" ? null : search, limit, offset };
}

export function escapeLikePattern(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll("%", "\\%")
    .replaceAll("_", "\\_");
}

export const onRequestListUsers: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
}) => {
  const guard = await requireSupervisor(request, env);
  if (!guard.ok) {
    return guard.response;
  }

  const query = parseListQuery(new URL(request.url).searchParams);
  if (!query.ok) {
    return jsonError(400, "validation_error", query.message);
  }

  let users: SupervisorUserSummary[];
  try {
    if (query.search === null) {
      const result = await env.DB.prepare(
        `SELECT ${SUMMARY_COLUMNS} FROM users ORDER BY student_id ASC LIMIT ? OFFSET ?`,
      )
        .bind(query.limit, query.offset)
        .all<SupervisorUserSummary>();
      users = result.results;
    } else {
      const escaped = escapeLikePattern(query.search);
      const result = await env.DB.prepare(
        `SELECT ${SUMMARY_COLUMNS} FROM users WHERE student_id LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\' ORDER BY student_id ASC LIMIT ? OFFSET ?`,
      )
        .bind(`${escaped}%`, `%${escaped}%`, query.limit, query.offset)
        .all<SupervisorUserSummary>();
      users = result.results;
    }
  } catch {
    console.error("user_list_failed");
    return jsonError(500, "internal_error", "Failed to list users.");
  }

  return jsonOk({ users });
};

// ---------------------------------------------------------------------------
// POST /api/supervisor/users/{ban|unban|remove|promote}
// Body: { student_id, reason? }
// ---------------------------------------------------------------------------

export type UserActionBody =
  | { ok: true; studentId: string; reason: string | null }
  | { ok: false; message: string };

export function parseUserActionBody(value: unknown): UserActionBody {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, message: "Request body must be a JSON object." };
  }
  const fields = value as Record<string, unknown>;
  const unexpected = Object.keys(fields).filter(
    (key) => key !== "student_id" && key !== "reason",
  );
  if (unexpected.length > 0) {
    return {
      ok: false,
      message: `Unexpected field(s): ${unexpected.join(", ")}.`,
    };
  }

  const { student_id, reason } = fields;
  if (typeof student_id !== "string" || !isValidStudentId(student_id)) {
    return {
      ok: false,
      message:
        "student_id must be exactly 12 digits starting with a year 1900-2099.",
    };
  }

  if (reason === undefined) {
    return { ok: true, studentId: student_id, reason: null };
  }
  if (typeof reason !== "string") {
    return { ok: false, message: "reason must be a string." };
  }
  const trimmedReason = reason.trim();
  if (trimmedReason.length > 500) {
    return { ok: false, message: "reason must be at most 500 characters." };
  }
  return {
    ok: true,
    studentId: student_id,
    reason: trimmedReason === "" ? null : trimmedReason,
  };
}

type ActionOutcome =
  | { kind: "applied"; user: SupervisorUserSummary }
  | { kind: "removed"; studentId: string }
  | { kind: "unchanged"; user: SupervisorUserSummary }
  | { kind: "error"; status: number; error: string; message: string };

async function applyUserAction(
  env: AuthGuardEnv,
  actor: AuthenticatedUser,
  action: UserManagementAction,
  targetStudentId: string,
  reason: string | null,
): Promise<ActionOutcome> {
  let target: SupervisorUserSummary | null;
  try {
    target = await env.DB.prepare(
      `SELECT ${SUMMARY_COLUMNS} FROM users WHERE student_id = ?`,
    )
      .bind(targetStudentId)
      .first<SupervisorUserSummary>();
  } catch {
    console.error("user_action_failed");
    return {
      kind: "error",
      status: 500,
      error: "internal_error",
      message: "User action failed. Please try again.",
    };
  }

  if (!target) {
    return {
      kind: "error",
      status: 404,
      error: "not_found",
      message: "User not found.",
    };
  }

  const isSelf = target.id === actor.id;

  if (action === "ban") {
    if (isSelf) {
      return {
        kind: "error",
        status: 403,
        error: "forbidden",
        message: "You cannot ban your own account.",
      };
    }
    if (target.status === "banned") {
      return { kind: "unchanged", user: target };
    }
  } else if (action === "unban") {
    if (target.status !== "banned") {
      return { kind: "unchanged", user: target };
    }
  } else if (action === "remove") {
    if (isSelf) {
      return {
        kind: "error",
        status: 403,
        error: "forbidden",
        message: "You cannot remove your own account.",
      };
    }
    if (target.role === "supervisor") {
      return {
        kind: "error",
        status: 403,
        error: "forbidden",
        message: "Supervisor accounts cannot be removed.",
      };
    }
  } else if (action === "promote") {
    if (target.role === "supervisor") {
      return { kind: "unchanged", user: target };
    }
    if (target.status !== "active") {
      return {
        kind: "error",
        status: 409,
        error: "conflict",
        message: "Cannot promote a banned account.",
      };
    }
  }

  const mutationSql =
    action === "ban"
      ? "UPDATE users SET status = 'banned', updated_at = datetime('now') WHERE id = ?"
      : action === "unban"
        ? "UPDATE users SET status = 'active', updated_at = datetime('now') WHERE id = ?"
        : action === "promote"
          ? "UPDATE users SET role = 'supervisor', updated_at = datetime('now') WHERE id = ?"
          : "DELETE FROM users WHERE id = ?";

  try {
    await env.DB.batch([
      env.DB.prepare(mutationSql).bind(target.id),
      env.DB.prepare(
        "INSERT INTO audit_log (actor_id, actor_student_id, action, target_id, target_student_id, reason) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(
        actor.id,
        actor.student_id,
        AUDIT_ACTION[action],
        target.id,
        target.student_id,
        reason,
      ),
    ]);
  } catch {
    console.error("user_action_failed");
    return {
      kind: "error",
      status: 500,
      error: "internal_error",
      message: "User action failed. Please try again.",
    };
  }

  if (action === "remove") {
    return { kind: "removed", studentId: target.student_id };
  }
  const user: SupervisorUserSummary = {
    ...target,
    status: action === "ban" ? "banned" : action === "unban" ? "active" : target.status,
    role: action === "promote" ? "supervisor" : target.role,
  };
  return { kind: "applied", user };
}

export function handleUserAction(
  action: UserManagementAction,
): PagesFunction<AuthGuardEnv> {
  return async ({ request, env }) => {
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

    const parsed = parseUserActionBody(body);
    if (!parsed.ok) {
      return jsonError(400, "validation_error", parsed.message);
    }

    const outcome = await applyUserAction(
      env,
      guard.user,
      action,
      parsed.studentId,
      parsed.reason,
    );

    if (outcome.kind === "error") {
      return jsonError(outcome.status, outcome.error, outcome.message);
    }
    if (outcome.kind === "removed") {
      return jsonOk({ ok: true, removed: outcome.studentId });
    }
    return jsonOk({ user: outcome.user });
  };
}
