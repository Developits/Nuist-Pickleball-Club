import {
  requireSupervisor,
  type AuthGuardEnv,
} from "./authGuard.ts";

interface NoticeRow {
  id: number;
  title: string;
  body: string;
  pinned: number;
  created_by: number;
  created_at: string;
  updated_at: string;
}

function jsonError(status: number, error: string, message: string): Response {
  return Response.json(
    { error, message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function serialize(row: NoticeRow) {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    pinned: row.pinned === 1,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export const onRequestListNotices: PagesFunction<{ DB: D1Database }> = async ({
  env,
}) => {
  const rows = (
    await env.DB.prepare(
      "SELECT id, title, body, pinned, created_by, created_at, updated_at FROM notices ORDER BY pinned DESC, created_at DESC, id DESC",
    ).all<NoticeRow>()
  ).results;
  return Response.json(
    { notices: rows.map(serialize) },
    { headers: { "Cache-Control": "no-store" } },
  );
};

async function parseBody(request: Request): Promise<unknown | Response> {
  try {
    return await request.json();
  } catch {
    return jsonError(400, "validation_error", "Request body must be valid JSON.");
  }
}

function asObject(value: unknown): Record<string, unknown> | Response {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return jsonError(400, "validation_error", "Request body must be a JSON object.");
  }
  return value as Record<string, unknown>;
}

async function audit(
  env: { DB: D1Database },
  actorId: number,
  actorStudentId: string,
  action: string,
  noticeId: number,
): Promise<void> {
  await env.DB.prepare(
    "INSERT INTO audit_log (actor_id, actor_student_id, action, target_id, target_student_id, reason) VALUES (?, ?, ?, ?, ?, NULL)",
  )
    .bind(actorId, actorStudentId, action, noticeId, `notice:${noticeId}`)
    .run();
}

export const onRequestCreateNotice: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
}) => {
  const guard = await requireSupervisor(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const body = await parseBody(request);
  if (body instanceof Response) return body;
  const fields = asObject(body);
  if (fields instanceof Response) return fields;
  const unexpected = Object.keys(fields).filter(
    (k) => k !== "title" && k !== "body" && k !== "pinned",
  );
  if (unexpected.length > 0) {
    return jsonError(
      400,
      "validation_error",
      `Unexpected field(s): ${unexpected.join(", ")}.`,
    );
  }
  const title = typeof fields.title === "string" ? fields.title.trim() : "";
  const text = typeof fields.body === "string" ? fields.body.trim() : "";
  if (title.length === 0 || title.length > 200) {
    return jsonError(400, "validation_error", "title is required (1-200 characters).");
  }
  if (text.length === 0 || text.length > 5000) {
    return jsonError(400, "validation_error", "body is required (1-5000 characters).");
  }
  if (fields.pinned !== undefined && typeof fields.pinned !== "boolean") {
    return jsonError(400, "validation_error", "pinned must be a boolean.");
  }

  const nowIso = new Date().toISOString();
  const created = await env.DB.prepare(
    "INSERT INTO notices (title, body, pinned, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(title, fields.body as string, fields.pinned ? 1 : 0, guard.user.id, nowIso, nowIso)
    .first<{ id: number }>();
  const noticeId = created!.id;
  await audit(env, guard.user.id, guard.user.student_id, "notice.create", noticeId);

  const row = await env.DB.prepare(
    "SELECT id, title, body, pinned, created_by, created_at, updated_at FROM notices WHERE id = ?",
  )
    .bind(noticeId)
    .first<NoticeRow>();
  return Response.json(
    { notice: serialize(row!) },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}

export const onRequestDeleteNotice: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
}) => {
  const guard = await requireSupervisor(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const body = await parseBody(request);
  if (body instanceof Response) return body;
  const fields = asObject(body);
  if (fields instanceof Response) return fields;
  const id = fields.id;
  if (typeof id !== "number" || !Number.isInteger(id) || id <= 0) {
    return jsonError(400, "validation_error", "id must be a positive integer.");
  }
  const result = await env.DB.prepare("DELETE FROM notices WHERE id = ?")
    .bind(id)
    .run();
  if (result.meta.changes === 0) {
    return jsonError(404, "not_found", "Notice not found.");
  }
  await audit(env, guard.user.id, guard.user.student_id, "notice.delete", id);
  return Response.json(
    { ok: true, removedId: id },
    { headers: { "Cache-Control": "no-store" } },
  );
};

function noticeIdFromParams(
  params: Record<string, string | string[] | undefined>,
): number | null {
  const raw = params.id;
  if (typeof raw !== "string" || !/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export const onRequestUpdateNotice: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireSupervisor(request, env);
  if (!guard.ok) return guard.response;
  const id = noticeIdFromParams(params);
  if (id === null) return jsonError(404, "not_found", "Notice not found.");
  const body = await parseBody(request);
  if (body instanceof Response) return body;
  const fields = asObject(body);
  if (fields instanceof Response) return fields;
  const unexpected = Object.keys(fields).filter(
    (k) => k !== "title" && k !== "body",
  );
  if (unexpected.length > 0) {
    return jsonError(
      400,
      "validation_error",
      `Unexpected field(s): ${unexpected.join(", ")}.`,
    );
  }
  const title = typeof fields.title === "string" ? fields.title.trim() : "";
  const text = typeof fields.body === "string" ? fields.body.trim() : "";
  if (title.length === 0 || title.length > 200) {
    return jsonError(400, "validation_error", "title is required (1-200 characters).");
  }
  if (text.length === 0 || text.length > 5000) {
    return jsonError(400, "validation_error", "body is required (1-5000 characters).");
  }
  const result = await env.DB.prepare(
    "UPDATE notices SET title = ?, body = ?, updated_at = ? WHERE id = ?",
  )
    .bind(title, text, new Date().toISOString(), id)
    .run();
  if (result.meta.changes === 0) {
    return jsonError(404, "not_found", "Notice not found.");
  }
  await audit(env, guard.user.id, guard.user.student_id, "notice.update", id);
  const row = await env.DB.prepare(
    "SELECT id, title, body, pinned, created_by, created_at, updated_at FROM notices WHERE id = ?",
  )
    .bind(id)
    .first<NoticeRow>();
  return Response.json(
    { notice: serialize(row!) },
    { headers: { "Cache-Control": "no-store" } },
  );
};

export const onRequestDeleteNoticeById: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
  params,
}) => {
  const guard = await requireSupervisor(request, env);
  if (!guard.ok) return guard.response;
  const id = noticeIdFromParams(params);
  if (id === null) return jsonError(404, "not_found", "Notice not found.");
  const result = await env.DB.prepare("DELETE FROM notices WHERE id = ?")
    .bind(id)
    .run();
  if (result.meta.changes === 0) {
    return jsonError(404, "not_found", "Notice not found.");
  }
  await audit(env, guard.user.id, guard.user.student_id, "notice.delete", id);
  return Response.json(
    { ok: true, removedId: id },
    { headers: { "Cache-Control": "no-store" } },
  );
};

export const onRequestPinNotice: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
}) => {
  const guard = await requireSupervisor(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const body = await parseBody(request);
  if (body instanceof Response) return body;
  const fields = asObject(body);
  if (fields instanceof Response) return fields;
  const id = fields.id;
  if (typeof id !== "number" || !Number.isInteger(id) || id <= 0) {
    return jsonError(400, "validation_error", "id must be a positive integer.");
  }
  if (typeof fields.pinned !== "boolean") {
    return jsonError(400, "validation_error", "pinned must be a boolean.");
  }
  const result = await env.DB.prepare(
    "UPDATE notices SET pinned = ?, updated_at = ? WHERE id = ?",
  )
    .bind(fields.pinned ? 1 : 0, new Date().toISOString(), id)
    .run();
  if (result.meta.changes === 0) {
    return jsonError(404, "not_found", "Notice not found.");
  }
  await audit(env, guard.user.id, guard.user.student_id, "notice.pin", id);
  const row = await env.DB.prepare(
    "SELECT id, title, body, pinned, created_by, created_at, updated_at FROM notices WHERE id = ?",
  )
    .bind(id)
    .first<NoticeRow>();
  return Response.json(
    { notice: serialize(row!) },
    { headers: { "Cache-Control": "no-store" } },
  );
};
