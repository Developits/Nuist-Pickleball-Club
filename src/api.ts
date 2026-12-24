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

async function putJson(
  path: string,
  body: unknown,
  fallback: string,
): Promise<unknown> {
  const response = await fetch(path, {
    method: "PUT",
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

async function deleteJson(path: string, fallback: string): Promise<unknown> {
  const response = await fetch(path, {
    method: "DELETE",
    credentials: "same-origin",
  });
  const data = await parseJson(response);
  if (!response.ok) {
    throw new ApiError(response.status, errorMessage(data, fallback));
  }
  return data;
}

export interface CreateChallengeInput {
  format: "singles" | "doubles";
  category?: string;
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

export async function updateChallenge(
  id: number,
  input: CreateChallengeInput,
): Promise<Challenge> {
  const data = await putJson(
    `/api/challenges/${id}`,
    input,
    "Could not update the challenge. Please try again.",
  );
  return (data as { challenge: Challenge }).challenge;
}

export async function deleteChallenge(id: number): Promise<void> {
  await deleteJson(
    `/api/challenges/${id}`,
    "Could not delete the challenge. Please try again.",
  );
}

export interface ChallengeListPage {
  challenges: Challenge[];
  hasMore: boolean;
  counts: { active: number; completed: number };
}

export async function listChallenges(opts?: {
  status?: "active" | "completed" | "all";
  limit?: number;
  before?: number;
}): Promise<ChallengeListPage> {
  const params = new URLSearchParams();
  if (opts?.status) params.set("status", opts.status);
  if (opts?.limit !== undefined) params.set("limit", String(opts.limit));
  if (opts?.before !== undefined) params.set("before", String(opts.before));
  const query = params.toString();
  const data = await getJson(
    `/api/challenges${query ? `?${query}` : ""}`,
    "Could not load your challenges.",
  );
  return data as ChallengeListPage;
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

export interface AuditEntry {
  id: number;
  actor_student_id: string;
  action: string;
  target_id: number | null;
  target_student_id: string;
  reason: string | null;
  created_at: string;
}

export async function getAuditLog(action?: string): Promise<AuditEntry[]> {
  const query = action ? `?action=${encodeURIComponent(action)}&limit=100` : "?limit=100";
  const data = await getJson(
    `/api/supervisor/audit-log${query}`,
    "Could not load the audit log.",
  );
  return (data as { entries: AuditEntry[] }).entries;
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

export interface TrophyEntry {
  tournamentId: number;
  tournamentTitle: string;
  category: string;
  placement: "champion" | "runner_up" | "third_place";
}

export interface ProfileMatchPagination {
  offset: number;
  limit: number;
  total: number;
  hasMore: boolean;
  nextOffset: number | null;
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
  matchPagination: ProfileMatchPagination;
  trophies: TrophyEntry[];
}

export async function getPublicProfile(
  id: number,
  options: { offset?: number } = {},
): Promise<PublicProfile> {
  const query =
    options.offset !== undefined ? `?offset=${encodeURIComponent(String(options.offset))}` : "";
  const data = await getJson(
    `/api/players/${id}/profile${query}`,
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

// ---------------------------------------------------------------------------
// Tournaments (Epic 5/6/7)
// ---------------------------------------------------------------------------

export interface TournamentFields {
  id: number;
  title: string;
  starts_on: string;
  ends_on: string;
  announcement: string;
  venue: string;
  status: string;
  courts_count: number;
  one_game_minutes: number;
  best_of_3_minutes: number;
  changeover_minutes: number;
  max_entries_per_student: number | null;
}

export interface TournamentCategorySummary {
  category: string;
  enabled: boolean;
  entry_cap: number | null;
  registration_deadline: string | null;
  entry_count: number;
  registration_status: string;
}

export interface TournamentFixture {
  id: number;
  category: string;
  round_no: number;
  round_label: string;
  position: number;
  is_third_place: boolean;
  format: string;
  status: string;
  court: number | null;
  estimated_start: string | null;
  winner_team: number | null;
  referee_id: number | null;
  team1: { user_id: number; student_id: string; name: string }[];
  team2: { user_id: number; student_id: string; name: string }[];
  team1_source: { fixture_id: number; outcome: string; label: string } | null;
  team2_source: { fixture_id: number; outcome: string; label: string } | null;
  // Live scoring fields (Epic 7; present on live/referee payloads).
  state?: unknown;
  games?: {
    game_no: number;
    team1_score: number;
    team2_score: number;
    winner_team: number | null;
  }[];
  serving?: {
    team: number;
    playerIndex: number;
    playerUserId: number;
    serverNumber: number;
  } | null;
}

export interface TournamentDetail {
  tournament: TournamentFields;
  categories: TournamentCategorySummary[];
  fixtures: TournamentFixture[];
  myEntries: {
    id: number;
    category: string;
    role: "registrant" | "partner";
    registrant: { id: number; student_id: string; name: string };
    partner: { id: number; student_id: string; name: string } | null;
  }[];
}

export interface TournamentListItem {
  tournament: TournamentFields;
  categories: TournamentCategorySummary[];
}

export async function listPublicTournaments(): Promise<TournamentListItem[]> {
  const data = await getJson("/api/tournaments", "Could not load tournaments.");
  return (data as { tournaments: TournamentListItem[] }).tournaments;
}

export async function getTournament(id: number): Promise<TournamentDetail> {
  return (await getJson(
    `/api/tournaments/${id}`,
    "Could not load the tournament.",
  )) as TournamentDetail;
}

export async function listSupervisorTournaments(): Promise<TournamentListItem[]> {
  const data = await getJson(
    "/api/supervisor/tournaments",
    "Could not load tournaments.",
  );
  return (data as { tournaments: TournamentListItem[] }).tournaments;
}

export interface CreateTournamentInput {
  title: string;
  startsOn: string;
  endsOn: string;
  announcement: string;
  venue: string;
  courtsCount: number;
  oneGameMinutes: number;
  bestOfThreeMinutes: number;
  changeoverMinutes: number;
  maxEntriesPerStudent: number | null;
  categories: {
    category: string;
    entryCap: number | null;
    registrationDeadline: string | null;
  }[];
}

export async function createTournament(
  input: CreateTournamentInput,
): Promise<TournamentDetail> {
  return (await postJson(
    "/api/supervisor/tournaments",
    input,
    "Could not create the tournament.",
  )) as TournamentDetail;
}

export async function updateTournament(
  id: number,
  input: {
    title: string;
    startsOn: string;
    endsOn: string;
    announcement: string;
    venue: string;
  },
): Promise<TournamentDetail> {
  return (await putJson(
    `/api/supervisor/tournaments/${id}`,
    input,
    "Could not update the tournament.",
  )) as TournamentDetail;
}

export async function deleteTournament(id: number): Promise<void> {
  await deleteJson(
    `/api/supervisor/tournaments/${id}`,
    "Could not delete the tournament.",
  );
}

export async function openTournamentRegistration(
  id: number,
): Promise<TournamentDetail> {
  return (await postJson(
    `/api/supervisor/tournaments/${id}/registration/open`,
    undefined,
    "Could not open registration.",
  )) as TournamentDetail;
}

export async function closeTournamentRegistration(
  id: number,
): Promise<TournamentDetail> {
  return (await postJson(
    `/api/supervisor/tournaments/${id}/registration/close`,
    undefined,
    "Could not close registration.",
  )) as TournamentDetail;
}

export async function registerTournamentEntry(
  tournamentId: number,
  body: { category: string; partnerStudentId?: string },
): Promise<unknown> {
  return postJson(
    `/api/tournaments/${tournamentId}/register`,
    body,
    "Could not register. Please try again.",
  );
}

export async function withdrawPartner(
  tournamentId: number,
  entryId: number,
): Promise<void> {
  await postJson(
    `/api/tournaments/${tournamentId}/entries/${entryId}/withdraw-partner`,
    undefined,
    "Could not withdraw.",
  );
}

export async function withdrawEntry(
  tournamentId: number,
  entryId: number,
): Promise<void> {
  await postJson(
    `/api/tournaments/${tournamentId}/entries/${entryId}/withdraw`,
    undefined,
    "Could not withdraw.",
  );
}

export interface SupervisorEntries {
  tournament: { id: number; title: string; status: string };
  categories: {
    category: string;
    enabled: boolean;
    entry_cap: number | null;
    registration_deadline: string | null;
    entry_count: number;
    entries: {
      id: number;
      registrant: { id: number; student_id: string; name: string; status: string } | null;
      partner: { id: number; student_id: string; name: string; status: string } | null;
      flags: string[];
      created_at: string;
    }[];
  }[];
}

export async function getSupervisorEntries(
  tournamentId: number,
): Promise<SupervisorEntries> {
  return (await getJson(
    `/api/supervisor/tournaments/${tournamentId}/entries`,
    "Could not load registrations.",
  )) as SupervisorEntries;
}

export async function removeTournamentEntry(
  tournamentId: number,
  entryId: number,
): Promise<void> {
  await postJson(
    `/api/supervisor/tournaments/${tournamentId}/entries/remove`,
    { entryId },
    "Could not remove the entry.",
  );
}

// Referee roster + draw (Epic 6)
export interface RosterReferee {
  id: number;
  student_id: string;
  name: string;
  gender: string;
  status: string;
}

export async function listReferees(
  tournamentId: number,
): Promise<RosterReferee[]> {
  const data = await getJson(
    `/api/supervisor/tournaments/${tournamentId}/referees`,
    "Could not load the referee roster.",
  );
  return (data as { referees: RosterReferee[] }).referees;
}

export async function addReferee(
  tournamentId: number,
  studentId: string,
): Promise<RosterReferee[]> {
  const data = await postJson(
    `/api/supervisor/tournaments/${tournamentId}/referees`,
    { studentId },
    "Could not add the referee.",
  );
  return (data as { referees: RosterReferee[] }).referees;
}

export async function removeReferee(
  tournamentId: number,
  studentId: string,
): Promise<RosterReferee[]> {
  const data = await postJson(
    `/api/supervisor/tournaments/${tournamentId}/referees/remove`,
    { studentId },
    "Could not remove the referee.",
  );
  return (data as { referees: RosterReferee[] }).referees;
}

export async function generateDraw(
  tournamentId: number,
  seed?: number,
): Promise<{ seed: number; fixtureCount: number }> {
  return (await postJson(
    `/api/supervisor/tournaments/${tournamentId}/draw/generate`,
    seed === undefined ? {} : { seed },
    "Could not generate the draw.",
  )) as { seed: number; fixtureCount: number };
}

export async function publishDraw(
  tournamentId: number,
): Promise<TournamentDetail> {
  return (await postJson(
    `/api/supervisor/tournaments/${tournamentId}/draw/publish`,
    {},
    "Could not publish the draw.",
  )) as TournamentDetail;
}

export async function voidDraw(
  tournamentId: number,
  reason: string,
): Promise<TournamentDetail> {
  return (await postJson(
    `/api/supervisor/tournaments/${tournamentId}/draw/void`,
    { reason },
    "Could not void the draw.",
  )) as TournamentDetail;
}

export async function overrideReferee(
  tournamentId: number,
  fixtureId: number,
  studentId: string,
): Promise<unknown> {
  return postJson(
    `/api/supervisor/tournaments/${tournamentId}/fixtures/${fixtureId}/referee`,
    { studentId },
    "Could not reassign the referee.",
  );
}
export async function getTournamentLive(
  tournamentId: number,
): Promise<TournamentDetail> {
  return (await getJson(
    `/api/tournaments/${tournamentId}/live`,
    "Could not load live tournament data.",
  )) as TournamentDetail;
}

export async function getFixture(
  fixtureId: number,
): Promise<{ fixture: TournamentFixture & { state?: unknown } }> {
  return (await getJson(
    `/api/fixtures/${fixtureId}`,
    "Could not load the fixture.",
  )) as { fixture: TournamentFixture & { state?: unknown } };
}

export async function startFixture(
  fixtureId: number,
  firstServingTeam: number,
): Promise<unknown> {
  return postJson(
    `/api/fixtures/${fixtureId}/start`,
    { firstServingTeam },
    "Could not start the match.",
  );
}

/** Fresh idempotency key for one rally/undo tap (offline retry safety). */
export function newClientKey(): string {
  const cryptoObj = globalThis.crypto as Crypto | undefined;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID();
  }
  return `k${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export async function recordRally(
  fixtureId: number,
  winnerTeam: number,
  clientKey?: string,
): Promise<unknown> {
  return postJson(
    `/api/fixtures/${fixtureId}/rally`,
    { winnerTeam, ...(clientKey ? { clientKey } : {}) },
    "Could not record the rally.",
  );
}

export async function undoRally(
  fixtureId: number,
  clientKey?: string,
): Promise<unknown> {
  return postJson(
    `/api/fixtures/${fixtureId}/undo`,
    clientKey ? { clientKey } : undefined,
    "Could not undo the rally.",
  );
}

export async function declareWalkover(
  fixtureId: number,
  body: { winnerTeam?: number; doubleWalkover?: boolean },
): Promise<unknown> {
  return postJson(
    `/api/fixtures/${fixtureId}/walkover`,
    body,
    "Could not declare the walkover.",
  );
}

// ---------------------------------------------------------------------------
// Public home, notices, player search (Epic 10 redesign)
// ---------------------------------------------------------------------------

export interface Notice {
  id: number;
  title: string;
  body: string;
  pinned: boolean;
  created_by: number;
  created_at: string;
  updated_at: string;
}

export async function listNotices(): Promise<Notice[]> {
  const data = await getJson("/api/notices", "Could not load notices.");
  return (data as { notices: Notice[] }).notices;
}

export async function createNotice(input: {
  title: string;
  body: string;
  pinned?: boolean;
}): Promise<Notice> {
  const data = await postJson(
    "/api/supervisor/notices",
    input,
    "Could not publish the notice.",
  );
  return (data as { notice: Notice }).notice;
}

export async function pinNotice(id: number, pinned: boolean): Promise<Notice> {
  const data = await postJson(
    "/api/supervisor/notices/pin",
    { id, pinned },
    "Could not update the notice.",
  );
  return (data as { notice: Notice }).notice;
}

export async function updateNotice(
  id: number,
  input: { title: string; body: string },
): Promise<Notice> {
  const data = await putJson(
    `/api/supervisor/notices/${id}`,
    input,
    "Could not update the notice.",
  );
  return (data as { notice: Notice }).notice;
}

export async function deleteNotice(id: number): Promise<void> {
  await deleteJson(
    `/api/supervisor/notices/${id}`,
    "Could not delete the notice.",
  );
}

export interface SearchedPlayer {
  id: number;
  student_id: string;
  name: string;
  gender: string;
}

export async function searchPlayers(query: string): Promise<SearchedPlayer[]> {
  const data = await getJson(
    `/api/players/search?q=${encodeURIComponent(query)}`,
    "Could not search players.",
  );
  return (data as { players: SearchedPlayer[] }).players;
}

export interface TournamentChampion {
  category: string;
  champion: string;
  runnerUp: string;
  thirdPlace: string | null;
}

export interface TournamentTeaser {
  id: number;
  title: string;
  starts_on: string;
  ends_on: string;
  venue: string;
  status: string;
  announcement: string;
  categories: string[];
  champions: TournamentChampion[];
}

export interface PublicTeasers {
  upcoming: TournamentTeaser[];
  past: TournamentTeaser[];
}

export interface MatchSetupInput {
  tossCallTeam: 1 | 2;
  tossResult: "heads" | "tails";
  tossWinnerTeam: 1 | 2;
  winnerChoice: "serve" | "side";
  firstServingTeam: 1 | 2;
  team1Side: "left" | "right";
  team1FirstServerId: number;
  team2FirstServerId: number;
}

export interface MatchScoringState {
  matchId: number;
  matchStatus: string;
  setup: MatchSetupInput | null;
  scores: [number, number];
  servingTeam: 1 | 2 | null;
  servingPlayerId: number | null;
  serverNumber: number | null;
  announcement: number[];
  complete: boolean;
  winnerTeam: 1 | 2 | null;
  sidesSwitched: boolean;
  teamOnLeft: 1 | 2 | null;
  rallyCount: number;
}

export async function getMatchScoring(matchId: number): Promise<MatchScoringState> {
  const data = await getJson(
    `/api/matches/${matchId}/scoring`,
    "Could not load live scoring.",
  );
  return (data as { scoring: MatchScoringState }).scoring;
}

export async function postMatchSetup(
  matchId: number,
  setup: MatchSetupInput,
): Promise<MatchScoringState> {
  const data = await postJson(
    `/api/matches/${matchId}/scoring/setup`,
    setup,
    "Could not save the toss setup.",
  );
  return (data as { scoring: MatchScoringState }).scoring;
}

export async function postMatchRally(
  matchId: number,
  winnerTeam: 1 | 2,
  clientKey?: string,
): Promise<MatchScoringState> {
  const data = await postJson(
    `/api/matches/${matchId}/scoring/rally`,
    { winnerTeam, ...(clientKey ? { clientKey } : {}) },
    "Could not record the rally.",
  );
  return (data as { scoring: MatchScoringState }).scoring;
}

export async function postMatchUndo(
  matchId: number,
  clientKey?: string,
): Promise<MatchScoringState> {
  const data = await postJson(
    `/api/matches/${matchId}/scoring/undo`,
    clientKey ? { clientKey } : undefined,
    "Could not undo the rally.",
  );
  return (data as { scoring: MatchScoringState }).scoring;
}

export async function listPublicTeasers(): Promise<PublicTeasers> {
  const data = await getJson(
    "/api/public/tournaments",
    "Could not load tournaments.",
  );
  return data as PublicTeasers;
}
