import type { SeasonRow } from "../lib/seasons.ts";

export const onRequestGet: PagesFunction<{ DB: D1Database }> = async ({
  env,
}) => {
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
