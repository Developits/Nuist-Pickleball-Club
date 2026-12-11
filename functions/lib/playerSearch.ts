import {
  requireAuthenticatedUser,
  type AuthGuardEnv,
} from "./authGuard.ts";
import { escapeLikePattern } from "./supervisorUsers.ts";

export const onRequestSearchPlayers: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim();
  if (q.length < 2 || q.length > 100) {
    return Response.json(
      { error: "validation_error", message: "q must be 2-100 characters." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  const escaped = escapeLikePattern(q);
  const players = (
    await env.DB.prepare(
      "SELECT id, student_id, name, gender FROM users WHERE status = 'active' " +
        "AND (student_id LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\') " +
        "ORDER BY name ASC, student_id ASC LIMIT 20",
    )
      .bind(`${escaped}%`, `%${escaped}%`)
      .all<{ id: number; student_id: string; name: string; gender: string }>()
  ).results;

  return Response.json(
    { players },
    { headers: { "Cache-Control": "no-store" } },
  );
};
