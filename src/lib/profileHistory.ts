import type { PublicProfile } from "../api.ts";

export function mergeProfileMatchPage(
  current: PublicProfile,
  next: PublicProfile,
): PublicProfile {
  const seen = new Set(current.matches.map((match) => match.match_id));
  return {
    ...next,
    matches: [
      ...current.matches,
      ...next.matches.filter((match) => !seen.has(match.match_id)),
    ],
  };
}
