import {
  requireAuthenticatedUser,
  type AuthGuardEnv,
} from "../lib/authGuard.ts";
import type { SeasonRow } from "../lib/seasons.ts";

export const onRequestGet: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const seasons = (
    await env.DB.prepare(
      "SELECT id, label, starts_on, ends_on, is_current, created_at FROM seasons ORDER BY starts_on DESC",
    ).all<SeasonRow>()
  ).results;
  return Response.json(
    { seasons },
    { headers: { "Cache-Control": "no-store" } },
  );
};
