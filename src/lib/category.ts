/**
 * Category derivation (PRD §4.1): the create form picks a target category
 * (which sets the format/team sizes), and the result is always derived and
 * verified server-side from the format and the players' genders — a
 * mismatch is rejected. The five ranking categories match the DB CHECK in
 * migrations/0004_create_seasons.sql.
 */
export type Gender = "male" | "female";

export type Category =
  | "mens_singles"
  | "womens_singles"
  | "mens_doubles"
  | "womens_doubles"
  | "mixed_doubles";

export type MatchFormat = "singles" | "doubles";

export const CATEGORIES: readonly Category[] = [
  "mens_singles",
  "womens_singles",
  "mens_doubles",
  "womens_doubles",
  "mixed_doubles",
];

export const CATEGORY_LABELS: Record<Category, string> = {
  mens_singles: "Men's Singles",
  womens_singles: "Women's Singles",
  mens_doubles: "Men's Doubles",
  womens_doubles: "Women's Doubles",
  mixed_doubles: "Mixed Doubles",
};

export const CATEGORY_FORMAT: Record<Category, MatchFormat> = {
  mens_singles: "singles",
  womens_singles: "singles",
  mens_doubles: "doubles",
  womens_doubles: "doubles",
  mixed_doubles: "doubles",
};

export function isCategory(value: unknown): value is Category {
  return (
    typeof value === "string" &&
    (CATEGORIES as readonly string[]).includes(value)
  );
}

export function isGender(value: unknown): value is Gender {
  return value === "male" || value === "female";
}

/**
 * Whether a player of this gender may appear in the category at all.
 * Team-level composition (e.g. mixed requires one of each) is enforced by
 * deriveCategory / categoryForTeam.
 */
const GENDERS_ALLOWED: Record<Category, readonly Gender[]> = {
  mens_singles: ["male"],
  womens_singles: ["female"],
  mens_doubles: ["male"],
  womens_doubles: ["female"],
  mixed_doubles: ["male", "female"],
};

export function isGenderAllowedInCategory(
  gender: Gender,
  category: Category,
): boolean {
  return GENDERS_ALLOWED[category].includes(gender);
}

export interface CategoryPlayer {
  /** DB user id when known; used only for duplicate detection. */
  id?: number | string;
  gender: Gender;
}

export interface DeriveCategoryInput {
  format: MatchFormat;
  team1: CategoryPlayer[];
  team2: CategoryPlayer[];
}

export type CategoryResult =
  | { ok: true; category: Category }
  | { ok: false; message: string };

function fail(message: string): CategoryResult {
  return { ok: false, message };
}

/** Validate raw player entries and return their genders, or an error message. */
function readPlayers(value: unknown): Gender[] | string {
  if (!Array.isArray(value)) {
    return "Each team must be a list of players.";
  }
  const genders: Gender[] = [];
  for (const player of value) {
    if (
      typeof player !== "object" ||
      player === null ||
      !isGender((player as { gender?: unknown }).gender)
    ) {
      return "Each player must have a gender of 'male' or 'female'.";
    }
    genders.push((player as { gender: Gender }).gender);
  }
  return genders;
}

export function categoryForTeam(
  format: MatchFormat,
  players: CategoryPlayer[],
): CategoryResult {
  const genders = readPlayers(players);
  if (typeof genders === "string") {
    return fail(genders);
  }

  if (format === "singles") {
    if (genders.length !== 1) {
      return fail("Singles requires exactly 1 player per team.");
    }
    return {
      ok: true,
      category: genders[0] === "male" ? "mens_singles" : "womens_singles",
    };
  }

  if (format === "doubles") {
    if (genders.length !== 2) {
      return fail("Doubles requires exactly 2 players per team.");
    }
    if (genders[0] === "male" && genders[1] === "male") {
      return { ok: true, category: "mens_doubles" };
    }
    if (genders[0] === "female" && genders[1] === "female") {
      return { ok: true, category: "womens_doubles" };
    }
    return { ok: true, category: "mixed_doubles" };
  }

  return fail("Format must be 'singles' or 'doubles'.");
}

function hasDuplicatePlayers(teams: unknown[]): boolean {
  const seen = new Set<string>();
  for (const team of teams) {
    if (!Array.isArray(team)) continue;
    for (const player of team) {
      if (typeof player !== "object" || player === null) continue;
      const id = (player as { id?: unknown }).id;
      if (id === undefined) continue;
      const key = `${typeof id}:${String(id)}`;
      if (seen.has(key)) return true;
      seen.add(key);
    }
  }
  return false;
}

export function deriveCategory(input: DeriveCategoryInput): CategoryResult {
  if (typeof input !== "object" || input === null) {
    return fail("Match format and teams are required.");
  }
  const { format, team1, team2 } = input;
  if (format !== "singles" && format !== "doubles") {
    return fail("Format must be 'singles' or 'doubles'.");
  }

  const team1Result = categoryForTeam(format, team1);
  if (!team1Result.ok) {
    return team1Result;
  }
  const team2Result = categoryForTeam(format, team2);
  if (!team2Result.ok) {
    return team2Result;
  }

  if (team1Result.category !== team2Result.category) {
    return fail(
      "Teams do not form a single category — opponents must match your team's category.",
    );
  }

  if (hasDuplicatePlayers([team1, team2])) {
    return fail("Players in a match must be distinct.");
  }

  return { ok: true, category: team1Result.category };
}
