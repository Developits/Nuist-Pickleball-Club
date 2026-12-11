import {
  requireAuthenticatedUser,
  type AuthGuardEnv,
} from "./authGuard.ts";

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function isSubsequence(needle: string, haystack: string): boolean {
  let i = 0;
  for (const ch of haystack) {
    if (ch === needle[i]) i += 1;
    if (i === needle.length) return true;
  }
  return needle.length === 0;
}

interface PlayerRow {
  id: number;
  student_id: string;
  name: string;
  gender: string;
}

// Lower is better. Returns null when the player does not match at all.
function matchScore(player: PlayerRow, digitQuery: string, nameQuery: string): number | null {
  const id = player.student_id;
  const name = normalize(player.name);
  if (digitQuery !== "" && id.startsWith(digitQuery)) return 0;
  if (name.startsWith(nameQuery)) return 1;
  if (name.includes(nameQuery)) return 2;
  if (digitQuery !== "" && id.includes(digitQuery)) return 3;
  if (isSubsequence(nameQuery, name)) return 4;
  return null;
}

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
  const nameQuery = normalize(q);
  if (nameQuery === "") {
    return Response.json(
      { players: [] },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  // Club-scale directory: fetch active players and rank fuzzy matches in
  // memory (prefix > substring > subsequence) across name and student ID.
  const rows = (
    await env.DB.prepare(
      "SELECT id, student_id, name, gender FROM users WHERE status = 'active' " +
        "ORDER BY name ASC, student_id ASC LIMIT 1000",
    ).all<PlayerRow>()
  ).results;

  const players = rows
    .map((player) => ({ player, score: matchScore(player, q.replace(/\D/g, ""), nameQuery) }))
    .filter((entry): entry is { player: PlayerRow; score: number } => entry.score !== null)
    .sort((a, b) => a.score - b.score || a.player.name.localeCompare(b.player.name))
    .slice(0, 10)
    .map((entry) => entry.player);

  return Response.json(
    { players },
    { headers: { "Cache-Control": "no-store" } },
  );
};
