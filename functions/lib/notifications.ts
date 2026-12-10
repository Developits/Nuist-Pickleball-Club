import {
  requireAuthenticatedUser,
  type AuthGuardEnv,
} from "./authGuard.ts";
import { streamEvents } from "./sse.ts";

export interface NotificationRow {
  id: number;
  user_id: number;
  type: string;
  data: string;
  read_at: string | null;
  created_at: string;
}

function jsonError(status: number, error: string, message: string): Response {
  return Response.json(
    { error, message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * Insert one notification per distinct user id (callers pass recipients
 * already filtered, e.g. excluding the actor). No-op for empty lists.
 */
export async function createNotifications(
  env: { DB: D1Database },
  userIds: number[],
  type: string,
  data: Record<string, unknown>,
): Promise<void> {
  const recipients = [...new Set(userIds)].filter(
    (id) => Number.isInteger(id) && id > 0,
  );
  if (recipients.length === 0) {
    return;
  }
  const payload = JSON.stringify(data);
  await env.DB.batch(
    recipients.map((userId) =>
      env.DB.prepare(
        "INSERT INTO notifications (user_id, type, data) VALUES (?, ?, ?)",
      ).bind(userId, type, payload),
    ),
  );
}

function parseListParams(params: URLSearchParams):
  | { ok: true; unreadOnly: boolean; limit: number; offset: number }
  | { ok: false; message: string } {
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
  const unread = params.get("unread");
  return {
    ok: true,
    unreadOnly: unread === "1" || unread === "true",
    limit,
    offset,
  };
}

export const onRequestListNotifications: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }

  const query = parseListParams(new URL(request.url).searchParams);
  if (!query.ok) {
    return jsonError(400, "validation_error", query.message);
  }

  const data = await listNotificationsData(env, guard.user.id, query);
  return Response.json(data, {
    headers: { "Cache-Control": "no-store" },
  });
};

export async function listNotificationsData(
  env: { DB: D1Database },
  userId: number,
  query: { unreadOnly: boolean; limit: number; offset: number },
) {
  const rows = (
    await env.DB.prepare(
      query.unreadOnly
        ? "SELECT id, user_id, type, data, read_at, created_at FROM notifications WHERE user_id = ? AND read_at IS NULL ORDER BY id DESC LIMIT ? OFFSET ?"
        : "SELECT id, user_id, type, data, read_at, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT ? OFFSET ?",
    )
      .bind(userId, query.limit, query.offset)
      .all<NotificationRow>()
  ).results;

  return {
    notifications: rows.map((row) => ({
      id: row.id,
      type: row.type,
      data: parseNotificationData(row.data),
      read_at: row.read_at,
      created_at: row.created_at,
    })),
  };
}

function parseNotificationData(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export const onRequestMarkNotificationsRead: PagesFunction<AuthGuardEnv> =
  async ({ request, env }) => {
    const guard = await requireAuthenticatedUser(request, env);
    if (!guard.ok) {
      return guard.response;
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
      (key) => key !== "id" && key !== "all",
    );
    if (unexpected.length > 0) {
      return jsonError(
        400,
        "validation_error",
        `Unexpected field(s): ${unexpected.join(", ")}.`,
      );
    }

    const nowIso = new Date().toISOString();
    let result;
    if (fields.all === true) {
      if (fields.id !== undefined) {
        return jsonError(
          400,
          "validation_error",
          "Provide either id or all, not both.",
        );
      }
      result = await env.DB.prepare(
        "UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL",
      )
        .bind(nowIso, guard.user.id)
        .run();
    } else if (Number.isInteger(fields.id) && (fields.id as number) > 0) {
      result = await env.DB.prepare(
        "UPDATE notifications SET read_at = ? WHERE user_id = ? AND id = ?",
      )
        .bind(nowIso, guard.user.id, fields.id)
        .run();
    } else {
      return jsonError(
        400,
        "validation_error",
        "Provide a positive id or {all:true}.",
      );
    }

    return Response.json(
      { updated: result.meta.changes },
      { headers: { "Cache-Control": "no-store" } },
    );
  };

/** Authenticated SSE feed of the caller's latest notifications (T-803). */
export const onRequestNotificationEvents: PagesFunction<AuthGuardEnv> =
  async ({ request, env }) => {
    const guard = await requireAuthenticatedUser(request, env);
    if (!guard.ok) {
      return guard.response;
    }
    const userId = guard.user.id;
    return streamEvents(async () => {
      const data = await listNotificationsData(env, userId, {
        unreadOnly: false,
        limit: 50,
        offset: 0,
      });
      const unreadCount = (
        await env.DB.prepare(
          "SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL",
        )
          .bind(userId)
          .first<{ n: number }>()
      )?.n ?? 0;
      return JSON.stringify({ ...data, unreadCount });
    });
  };
