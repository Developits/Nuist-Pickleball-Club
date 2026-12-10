import {
  requireSupervisor,
  type AuthGuardEnv,
} from "./authGuard.ts";

export interface AuditLogRow {
  id: number;
  actor_id: number | null;
  actor_student_id: string;
  action: string;
  target_id: number | null;
  target_student_id: string;
  reason: string | null;
  created_at: string;
}

const MAX_ACTION_LENGTH = 100;

export const onRequestListAuditLog: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
}) => {
  const guard = await requireSupervisor(request, env);
  if (!guard.ok) {
    return guard.response;
  }

  const params = new URL(request.url).searchParams;
  const action = params.get("action");
  if (action !== null && action.length > MAX_ACTION_LENGTH) {
    return Response.json(
      { error: "validation_error", message: "action filter is too long." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  let limit = 50;
  const limitRaw = params.get("limit");
  if (limitRaw !== null) {
    if (!/^\d+$/.test(limitRaw)) {
      return Response.json(
        { error: "validation_error", message: "limit must be an integer 1-200." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    limit = Number(limitRaw);
    if (limit < 1 || limit > 200) {
      return Response.json(
        { error: "validation_error", message: "limit must be an integer 1-200." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
  }
  let offset = 0;
  const offsetRaw = params.get("offset");
  if (offsetRaw !== null) {
    if (!/^\d+$/.test(offsetRaw)) {
      return Response.json(
        { error: "validation_error", message: "offset must be a non-negative integer." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    offset = Number(offsetRaw);
  }

  const rows = (
    await env.DB.prepare(
      action === null
        ? "SELECT id, actor_id, actor_student_id, action, target_id, target_student_id, reason, created_at " +
            "FROM audit_log ORDER BY id DESC LIMIT ? OFFSET ?"
        : "SELECT id, actor_id, actor_student_id, action, target_id, target_student_id, reason, created_at " +
            "FROM audit_log WHERE action = ? ORDER BY id DESC LIMIT ? OFFSET ?",
    )
      .bind(...(action === null ? [limit, offset] : [action, limit, offset]))
      .all<AuditLogRow>()
  ).results;

  return Response.json(
    { entries: rows },
    { headers: { "Cache-Control": "no-store" } },
  );
};
