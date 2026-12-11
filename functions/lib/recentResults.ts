import {
  requireAuthenticatedUser,
  type AuthGuardEnv,
} from "./authGuard.ts";

export const onRequestRecentResults: PagesFunction<AuthGuardEnv> = async ({
  request,
  env,
}) => {
  const guard = await requireAuthenticatedUser(request, env);
  if (!guard.ok) {
    return guard.response;
  }
  const limitRaw = new URL(request.url).searchParams.get("limit");
  let limit = 10;
  if (limitRaw !== null) {
    if (!/^\d+$/.test(limitRaw)) {
      return Response.json(
        { error: "validation_error", message: "limit must be an integer 1-50." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    limit = Number(limitRaw);
    if (limit < 1 || limit > 50) {
      return Response.json(
        { error: "validation_error", message: "limit must be an integer 1-50." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
  }

  const rows = (
    await env.DB.prepare(
      "SELECT m.id AS match_id, m.challenge_id, m.category, m.status, m.submitted_at, " +
        "g.team1_score, g.team2_score, g.winner_team " +
        "FROM matches m LEFT JOIN game_records g ON g.match_id = m.id AND g.game_no = 1 " +
        "WHERE m.status IN ('completed', 'voided') " +
        "ORDER BY COALESCE(m.submitted_at, m.updated_at) DESC, m.id DESC LIMIT ?",
    )
      .bind(limit)
      .all<{
        match_id: number;
        challenge_id: number;
        category: string;
        status: string;
        submitted_at: string | null;
        team1_score: number | null;
        team2_score: number | null;
        winner_team: number | null;
      }>()
  ).results;

  const results = [];
  for (const row of rows) {
    const players = (
      await env.DB.prepare(
        "SELECT mp.user_id, mp.team, u.student_id, u.name FROM match_participants mp JOIN users u ON u.id = mp.user_id " +
          "WHERE mp.match_id = ? ORDER BY mp.team ASC, mp.user_id ASC",
      )
        .bind(row.match_id)
        .all<{ user_id: number; team: number; student_id: string; name: string }>()
    ).results;
    results.push({
      match_id: row.match_id,
      challenge_id: row.challenge_id,
      category: row.category,
      status: row.status,
      team1_score: row.team1_score,
      team2_score: row.team2_score,
      winner_team: row.winner_team,
      submitted_at: row.submitted_at,
      players: players.map((p) => ({
        user_id: p.user_id,
        student_id: p.student_id,
        name: p.name,
        team: p.team,
      })),
    });
  }

  return Response.json(
    { results },
    { headers: { "Cache-Control": "no-store" } },
  );
};
