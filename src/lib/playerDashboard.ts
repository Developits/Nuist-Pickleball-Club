import type {
  Challenge,
  ProfileCategory,
  ProfileMatch,
  TournamentListItem,
} from "../api.ts";
import {
  isCategory,
  isGender,
  isGenderAllowedInCategory,
} from "./category.ts";
import { shanghaiDateParts } from "./season.ts";

export type PlayerTaskKind =
  | "resume-scoring"
  | "start-match"
  | "referee-invitation"
  | "player-invitation";

export interface PlayerTask {
  kind: PlayerTaskKind;
  challenge: Challenge;
  priority: 0 | 1 | 2 | 3;
}

const TASK_PRIORITY: Record<PlayerTaskKind, 0 | 1 | 2 | 3> = {
  "resume-scoring": 0,
  "start-match": 1,
  "referee-invitation": 2,
  "player-invitation": 3,
};

function taskKindFor(challenge: Challenge, userId: number): PlayerTaskKind | null {
  const isReferee = challenge.referee?.id === userId;
  const me = challenge.players.find((player) => player.id === userId);

  if (challenge.status === "started") {
    return isReferee ? "resume-scoring" : null;
  }
  if (challenge.status === "accepted") {
    return isReferee ? "start-match" : null;
  }
  if (challenge.status === "pending") {
    if (isReferee && !challenge.referee_accepted) return "referee-invitation";
    if (me !== undefined && !me.accepted) return "player-invitation";
  }
  return null;
}

export function derivePlayerTasks(
  challenges: Challenge[],
  userId: number,
): PlayerTask[] {
  const seen = new Set<number>();
  const tasks: PlayerTask[] = [];

  for (const challenge of challenges) {
    if (seen.has(challenge.id)) continue;
    seen.add(challenge.id);

    const kind = taskKindFor(challenge, userId);
    if (kind === null) continue;
    tasks.push({ kind, challenge, priority: TASK_PRIORITY[kind] });
  }

  return tasks.sort(
    (a, b) =>
      a.priority - b.priority || a.challenge.id - b.challenge.id,
  );
}

export function selectCategoryStats(
  categories: ProfileCategory[],
  selected: string | null,
): ProfileCategory | null {
  if (categories.length === 0) return null;
  return categories.find((category) => category.category === selected) ?? categories[0];
}

export function selectRecentResults(
  matches: ProfileMatch[],
  limit = 5,
): ProfileMatch[] {
  if (!Number.isInteger(limit) || limit < 0) {
    throw new Error("Recent results limit must be a non-negative integer.");
  }
  return matches
    .filter((match) => match.status === "completed" && match.won !== null)
    .slice(0, limit);
}

const UPCOMING_STATUSES = new Set([
  "registration_open",
  "published",
  "live",
]);

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export function selectUpcomingEvent(
  tournaments: TournamentListItem[],
  gender: string,
  now: Date = new Date(),
): TournamentListItem | null {
  if (!isGender(gender)) return null;

  const { year, month, day } = shanghaiDateParts(now);
  const today = `${year}-${pad2(month)}-${pad2(day)}`;

  const eligible = tournaments
    .filter((item) => {
      const event = item.tournament;
      if (!UPCOMING_STATUSES.has(event.status)) return false;
      if (event.ends_on < today) return false;
      return item.categories.some(
        (category) =>
          category.enabled &&
          isCategory(category.category) &&
          isGenderAllowedInCategory(gender, category.category),
      );
    })
    .sort(
      (a, b) =>
        a.tournament.starts_on.localeCompare(b.tournament.starts_on) ||
        a.tournament.id - b.tournament.id,
    );

  return eligible[0] ?? null;
}
