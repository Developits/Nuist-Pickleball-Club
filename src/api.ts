export interface PublicUser {
  id?: number;
  student_id: string;
  name: string;
  gender: string;
  role: string;
  status: string;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

type FetchFn = typeof fetch;

async function parseJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function errorMessage(data: unknown, fallback: string): string {
  if (
    typeof data === "object" &&
    data !== null &&
    "message" in data &&
    typeof (data as { message: unknown }).message === "string"
  ) {
    return (data as { message: string }).message;
  }
  return fallback;
}

function userFrom(data: unknown): PublicUser {
  return (data as { user: PublicUser }).user;
}

export interface RegisterInput {
  student_id: string;
  name: string;
  gender: string;
  password: string;
}

export async function registerUser(
  input: RegisterInput,
  fetchFn: FetchFn = fetch,
): Promise<PublicUser> {
  const response = await fetchFn("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(input),
  });
  const data = await parseJson(response);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      errorMessage(data, "Registration failed. Please try again."),
    );
  }
  return userFrom(data);
}

export async function loginUser(
  input: { student_id: string; password: string },
  fetchFn: FetchFn = fetch,
): Promise<PublicUser> {
  const response = await fetchFn("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(input),
  });
  const data = await parseJson(response);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      errorMessage(data, "Sign-in failed. Please try again."),
    );
  }
  return userFrom(data);
}

export async function logoutUser(fetchFn: FetchFn = fetch): Promise<void> {
  const response = await fetchFn("/api/auth/logout", {
    method: "POST",
    credentials: "same-origin",
  });
  if (!response.ok) {
    throw new ApiError(response.status, "Logout failed. Please try again.");
  }
}

/** Current session user from the DB-backed guard, or null when signed out. */
export async function fetchCurrentUser(
  fetchFn: FetchFn = fetch,
): Promise<PublicUser | null> {
  const response = await fetchFn("/api/me", {
    method: "GET",
    credentials: "same-origin",
  });
  if (response.status === 401) {
    return null;
  }
  const data = await parseJson(response);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      errorMessage(data, "Could not load your session."),
    );
  }
  return userFrom(data);
}

// ---------------------------------------------------------------------------
// Everyday challenges, matches, notifications (Epic 3)
// ---------------------------------------------------------------------------

export interface ChallengePlayer {
  id: number;
  student_id: string;
  name: string;
  gender: string;
  team: number;
  accepted: boolean;
}

export interface ChallengeMatch {
  id: number;
  challenge_id: number;
  category: string;
  status: string;
  referee_id: number;
  correction_deadline: string | null;
  submitted_at: string | null;
  voided_at: string | null;
  void_reason: string | null;
  game: {
    team1_score: number;
    team2_score: number;
    winner_team: number;
    correction_count: number;
  } | null;
}

export interface Challenge {
  id: number;
  format: string;
  category: string;
  status: string;
  created_by: number;
  referee: { id: number; student_id: string; name: string; gender: string } | null;
  referee_accepted: boolean;
  players: ChallengePlayer[];
  expires_at: string;
  match_id: number | null;
  match: ChallengeMatch | null;
  created_at: string;
}

export interface NotificationItem {
  id: number;
  type: string;
  data: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

async function getJson(path: string, fallback: string): Promise<unknown> {
  const response = await fetch(path, {
    method: "GET",
    credentials: "same-origin",
  });
  const data = await parseJson(response);
  if (!response.ok) {
    throw new ApiError(response.status, errorMessage(data, fallback));
  }
  return data;
}

async function postJson(
  path: string,
  body: unknown,
  fallback: string,
): Promise<unknown> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await parseJson(response);
  if (!response.ok) {
    throw new ApiError(response.status, errorMessage(data, fallback));
  }
  return data;
}

export interface CreateChallengeInput {
  format: "singles" | "doubles";
  team1StudentIds: string[];
  team2StudentIds: string[];
  refereeStudentId?: string;
  refereeSelf?: boolean;
}

export async function createChallenge(
  input: CreateChallengeInput,
): Promise<Challenge> {
  const data = await postJson(
    "/api/challenges",
    input,
    "Could not create the challenge. Please try again.",
  );
  return (data as { challenge: Challenge }).challenge;
}

export async function listChallenges(): Promise<Challenge[]> {
  const data = await getJson(
    "/api/challenges",
    "Could not load your challenges.",
  );
  return (data as { challenges: Challenge[] }).challenges;
}

export async function acceptChallenge(id: number): Promise<Challenge> {
  const data = await postJson(
    `/api/challenges/${id}/accept`,
    undefined,
    "Could not accept the challenge.",
  );
  return (data as { challenge: Challenge }).challenge;
}

export async function declineChallenge(id: number): Promise<Challenge> {
  const data = await postJson(
    `/api/challenges/${id}/decline`,
    undefined,
    "Could not decline the challenge.",
  );
  return (data as { challenge: Challenge }).challenge;
}

export async function startChallenge(id: number): Promise<Challenge> {
  const data = await postJson(
    `/api/challenges/${id}/start`,
    undefined,
    "Could not start the match.",
  );
  return (data as { challenge: Challenge }).challenge;
}

export async function submitScore(
  matchId: number,
  score: { team1Score: number; team2Score: number },
): Promise<Challenge> {
  const data = await postJson(
    `/api/matches/${matchId}/score`,
    score,
    "Could not submit the score.",
  );
  return (data as { challenge: Challenge }).challenge;
}

export async function correctScore(
  matchId: number,
  score: { team1Score: number; team2Score: number },
): Promise<Challenge> {
  const data = await postJson(
    `/api/matches/${matchId}/score/correction`,
    score,
    "Could not correct the score.",
  );
  return (data as { challenge: Challenge }).challenge;
}

export async function voidMatch(
  matchId: number,
  reason: string,
): Promise<Challenge> {
  const data = await postJson(
    `/api/supervisor/matches/${matchId}/void`,
    { reason },
    "Could not void the result.",
  );
  return (data as { challenge: Challenge }).challenge;
}

export async function listNotifications(
  unreadOnly = false,
): Promise<NotificationItem[]> {
  const data = await getJson(
    unreadOnly ? "/api/notifications?unread=1&limit=100" : "/api/notifications",
    "Could not load notifications.",
  );
  return (data as { notifications: NotificationItem[] }).notifications;
}

export async function markNotificationRead(id: number): Promise<void> {
  await postJson(
    "/api/notifications/read",
    { id },
    "Could not mark the notification read.",
  );
}

export async function markAllNotificationsRead(): Promise<void> {
  await postJson(
    "/api/notifications/read",
    { all: true },
    "Could not mark notifications read.",
  );
}

// ---------------------------------------------------------------------------
// Public leaderboard, profiles, recent results (Epic 4)
// ---------------------------------------------------------------------------

export interface LeaderboardRow {
  user_id: number;
  student_id: string;
  name: string;
  gender: string;
  rating: number;
  matches: number;
  wins: number;
  losses: number;
  win_rate: number;
  tier: "ranked" | "provisional";
  rank: number | null;
}

export interface LeaderboardResponse {
  season: { id: number | null; label: string; starts_on: string; ends_on: string };
  category: string;
  ranked: LeaderboardRow[];
  provisional: LeaderboardRow[];
}

export interface SeasonSummary {
  id: number;
  label: string;
  starts_on: string;
  ends_on: string;
  is_current: number;
}

export async function getSeasons(): Promise<SeasonSummary[]> {
  const data = await getJson("/api/seasons", "Could not load seasons.");
  return (data as { seasons: SeasonSummary[] }).seasons;
}

export async function getLeaderboard(
  category: string,
  seasonId?: number,
): Promise<LeaderboardResponse> {
  const query = new URLSearchParams({ category });
  if (seasonId !== undefined) query.set("seasonId", String(seasonId));
  const data = await getJson(
    `/api/leaderboard?${query.toString()}`,
    "Could not load the leaderboard.",
  );
  return data as LeaderboardResponse;
}

export interface ProfileCategory {
  category: string;
  rating: number;
  matches: number;
  wins: number;
  losses: number;
  win_rate: number;
  tier: "ranked" | "provisional";
  rank: number | null;
}

export interface ProfileMatch {
  match_id: number;
  challenge_id: number;
  category: string;
  status: string;
  team: number;
  won: boolean | null;
  team1_score: number | null;
  team2_score: number | null;
  winner_team: number | null;
  submitted_at: string | null;
  void_reason: string | null;
  players: { user_id: number; student_id: string; name: string; team: number }[];
}

export interface PublicProfile {
  player: {
    id: number;
    student_id: string;
    name: string;
    gender: string;
    role: string;
  };
  currentSeason: { id: number | null; label: string; starts_on: string; ends_on: string };
  categories: ProfileCategory[];
  archivedSeasons: {
    season: { id: number | null; label: string; starts_on: string; ends_on: string };
    categories: Omit<ProfileCategory, "tier" | "rank">[];
  }[];
  matches: ProfileMatch[];
  trophies: unknown[];
}

export async function getPublicProfile(id: number): Promise<PublicProfile> {
  const data = await getJson(
    `/api/players/${id}/profile`,
    "Could not load the player profile.",
  );
  return (data as { profile: PublicProfile }).profile;
}

export interface RecentResult {
  match_id: number;
  challenge_id: number;
  category: string;
  status: string;
  team1_score: number | null;
  team2_score: number | null;
  winner_team: number | null;
  submitted_at: string | null;
  players: { user_id: number; student_id: string; name: string; team: number }[];
}

export async function getRecentResults(limit = 10): Promise<RecentResult[]> {
  const data = await getJson(
    `/api/results/recent?limit=${limit}`,
    "Could not load recent results.",
  );
  return (data as { results: RecentResult[] }).results;
}
