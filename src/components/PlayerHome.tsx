import { useCallback, useEffect, useState } from "react";
import {
  ApiError,
  acceptChallenge,
  declineChallenge,
  getMatchScoring,
  getPublicProfile,
  listChallenges,
  listPublicTournaments,
  startChallenge,
  type Challenge,
  type MatchScoringState,
  type ProfileCategory,
  type ProfileMatch,
  type PublicProfile,
  type PublicUser,
  type TournamentListItem,
} from "../api.ts";
import { EverydayScoring } from "./EverydayScoring.tsx";
import { CATEGORY_LABELS, isCategory } from "../lib/category.ts";
import {
  derivePlayerTasks,
  selectCategoryStats,
  selectRecentResults,
  selectUpcomingEvent,
  type PlayerTask,
} from "../lib/playerDashboard.ts";
import { PROVISIONAL_MATCH_THRESHOLD } from "../lib/rating.ts";

function categoryLabel(category: string): string {
  return isCategory(category) ? CATEGORY_LABELS[category] : category;
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

function teamNames(
  players: { name: string; team: number }[],
  team: number,
): string {
  return players
    .filter((player) => player.team === team)
    .map((player) => player.name)
    .join(" + ");
}

function challengeTeamNames(challenge: Challenge, team: number): string {
  return teamNames(challenge.players, team);
}

function creatorName(challenge: Challenge, userId: number | undefined): string | null {
  if (challenge.created_by === userId) return null;
  const player = challenge.players.find(
    (candidate) => candidate.id === challenge.created_by,
  );
  if (player) return player.name;
  if (challenge.referee?.id === challenge.created_by) {
    return challenge.referee.name;
  }
  return null;
}

function taskHeading(kind: PlayerTask["kind"]): string {
  switch (kind) {
    case "resume-scoring":
      return "Resume scoring";
    case "start-match":
      return "Ready to start";
    case "referee-invitation":
      return "Referee invitation";
    case "player-invitation":
      return "Review invitation";
  }
}

function standingText(category: ProfileCategory): string {
  if (category.tier === "provisional") {
    return `Provisional · ${Math.min(category.matches, PROVISIONAL_MATCH_THRESHOLD)} of ${PROVISIONAL_MATCH_THRESHOLD} matches`;
  }
  return typeof category.rank === "number" && category.rank > 0
    ? `Rank #${category.rank}`
    : "Rank unavailable";
}

function formatEventDate(value: string): string {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
}

function formatEventDateRange(startsOn: string, endsOn: string): string {
  return startsOn === endsOn
    ? formatEventDate(startsOn)
    : `${formatEventDate(startsOn)} – ${formatEventDate(endsOn)}`;
}

const EVENT_STATUS_LABELS: Record<string, string> = {
  registration_open: "Registration open",
  published: "Fixtures published",
  live: "Live now",
};

export interface Loadable<T> {
  status: "loading" | "ready" | "error";
  data: T;
  error: string | null;
}

export interface PlayerHomeViewProps {
  user: PublicUser;
  challenges: Loadable<Challenge[]>;
  profile: Loadable<PublicProfile | null>;
  tournaments: Loadable<TournamentListItem[]>;
  selectedCategory: string | null;
  onSelectCategory: (category: string) => void;
  busyId: number | null;
  actionError: string | null;
  onAccept: (challenge: Challenge) => void;
  onDecline: (challenge: Challenge) => void;
  onStart: (challenge: Challenge) => void;
  onResumeScoring: (challenge: Challenge) => void;
  onOpenChallenge: (challengeId?: number) => void;
  onOpenTournament: (tournamentId: number) => void;
  onRetryChallenges: () => void;
  onRetryProfile: () => void;
  onRetryTournaments: () => void;
  now?: Date;
}

function LiveRow({
  challenge,
  onOpen,
}: {
  challenge: Challenge;
  onOpen: () => void;
}) {
  const [state, setState] = useState<MatchScoringState | null>(null);
  const matchId = challenge.match?.id ?? null;

  useEffect(() => {
    if (matchId === null) return;
    let cancelled = false;
    const load = () => {
      getMatchScoring(matchId)
        .then((next) => {
          if (!cancelled) setState(next);
        })
        .catch(() => undefined);
    };
    load();
    const timer = setInterval(load, 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [matchId]);

  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-[60px] w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left shadow-sm"
    >
      <span className="shrink-0 animate-pulse rounded-full bg-ball px-2.5 py-1 text-xs font-bold text-court-deep">
        LIVE
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold text-ink">
          {categoryLabel(challenge.category)} · {challengeTeamNames(challenge, 1)}{" "}
          vs {challengeTeamNames(challenge, 2)}
        </span>
        <span className="block text-sm text-slate-500" aria-live="polite">
          {state?.setup
            ? `${state.scores[0]}–${state.scores[1]}${state.servingPlayerId !== null ? ` · Serving ${challenge.players.find((p) => p.id === state.servingPlayerId)?.name ?? ""}` : ""}`
            : "Started"}
        </span>
      </span>
    </button>
  );
}

function SectionError({
  message,
  retryLabel,
  onRetry,
}: {
  message: string;
  retryLabel: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800"
    >
      <span>{message}</span>
      <button
        type="button"
        aria-label={retryLabel}
        onClick={onRetry}
        className="min-h-11 rounded-full border border-red-300 bg-white px-4 text-sm font-semibold text-red-800"
      >
        Retry
      </button>
    </div>
  );
}

function TaskCard({
  task,
  user,
  busyId,
  primary,
  onAccept,
  onDecline,
  onStart,
  onResumeScoring,
}: {
  task: PlayerTask;
  user: PublicUser;
  busyId: number | null;
  primary: boolean;
  onAccept: (challenge: Challenge) => void;
  onDecline: (challenge: Challenge) => void;
  onStart: (challenge: Challenge) => void;
  onResumeScoring: (challenge: Challenge) => void;
}) {
  const challenge = task.challenge;
  const busy = busyId === challenge.id;
  const invitation =
    task.kind === "player-invitation" || task.kind === "referee-invitation";
  const inviter = invitation ? creatorName(challenge, user.id) : null;
  const accent =
    task.kind === "resume-scoring" || task.kind === "start-match"
      ? "border-l-ball"
      : "border-l-amber-400";

  return (
    <article
      className={`rounded-2xl border border-slate-200 ${primary ? `border-l-4 ${accent} bg-amber-50/70 p-4 shadow-sm` : "bg-white p-4"}`}
    >
      <p className="text-xs font-bold tracking-wide text-slate-600 uppercase">
        {taskHeading(task.kind)}
      </p>
      <p className="mt-1 break-words text-base font-semibold text-ink">
        {categoryLabel(challenge.category)} · {challengeTeamNames(challenge, 1)}{" "}
        vs {challengeTeamNames(challenge, 2)}
      </p>
      <p className="mt-1 text-sm text-slate-600">
        Challenge #{challenge.id}
        {inviter ? ` · Invited by ${inviter}` : ""}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {task.kind === "resume-scoring" ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => onResumeScoring(challenge)}
            className="min-h-11 rounded-full bg-ball px-4 text-sm font-bold text-court-deep disabled:opacity-50"
          >
            Resume scoring
          </button>
        ) : null}
        {task.kind === "start-match" ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => onStart(challenge)}
            className="min-h-11 rounded-full bg-court px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Starting…" : "Start match"}
          </button>
        ) : null}
        {invitation ? (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => onAccept(challenge)}
              className="min-h-11 rounded-full bg-court px-4 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Working…" : "Accept"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onDecline(challenge)}
              className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold disabled:opacity-50"
            >
              Decline
            </button>
          </>
        ) : null}
      </div>
    </article>
  );
}

function RecentResultRow({ match }: { match: ProfileMatch }) {
  return (
    <li
      data-match-id={match.match_id}
      className="flex items-start justify-between gap-3 px-4 py-3"
    >
      <div className="min-w-0 flex-1">
        <p className="break-words text-[15px] font-semibold text-ink">
          {categoryLabel(match.category)} · {teamNames(match.players, 1)} vs{" "}
          {teamNames(match.players, 2)}
        </p>
        <p className="mt-0.5 text-sm text-slate-500">Match #{match.match_id}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-sm font-bold tabular-nums text-slate-700">
          {match.team1_score !== null && match.team2_score !== null
            ? `${match.team1_score}–${match.team2_score}`
            : "—"}
        </p>
        <p
          className={`text-sm font-medium ${match.won ? "text-emerald-700" : "text-slate-600"}`}
        >
          {match.won ? "Won" : "Lost"}
        </p>
      </div>
    </li>
  );
}

export function PlayerHomeView({
  user,
  challenges,
  profile,
  tournaments,
  selectedCategory,
  onSelectCategory,
  busyId,
  actionError,
  onAccept,
  onDecline,
  onStart,
  onResumeScoring,
  onOpenChallenge,
  onOpenTournament,
  onRetryChallenges,
  onRetryProfile,
  onRetryTournaments,
  now = new Date(),
}: PlayerHomeViewProps) {
  const tasks =
    challenges.status === "ready"
      ? derivePlayerTasks(challenges.data, user.id ?? -1)
      : [];
  const priorityTask = tasks[0] ?? null;
  const secondaryTasks = tasks.slice(1);
  const live =
    challenges.status === "ready"
      ? challenges.data.filter(
          (challenge) =>
            challenge.status === "started" &&
            challenge.referee?.id !== user.id,
        )
      : [];

  const profileData =
    profile.status === "ready" ? profile.data : null;
  const selectedStats = profileData
    ? selectCategoryStats(profileData.categories, selectedCategory)
    : null;
  const recent = profileData ? selectRecentResults(profileData.matches, 5) : [];
  const upcoming =
    tournaments.status === "ready"
      ? selectUpcomingEvent(tournaments.data, user.gender, now)
      : null;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="break-words font-display text-3xl font-bold tracking-tight text-ink">
        {user.name}
      </h1>

      {actionError ? (
        <p
          role="alert"
          className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800"
        >
          {actionError}
        </p>
      ) : null}

      <section aria-labelledby="needs-you-heading" className="mt-8">
        <h2
          id="needs-you-heading"
          className="font-display text-xl font-semibold text-ink"
        >
          Needs you
        </h2>
        {challenges.status === "loading" ? (
          <p role="status" className="mt-3 text-base text-slate-500">
            Loading your actions…
          </p>
        ) : challenges.status === "error" ? (
          <SectionError
            message={challenges.error ?? "Could not load your matches."}
            retryLabel="Retry matches"
            onRetry={onRetryChallenges}
          />
        ) : priorityTask ? (
          <>
            <div className="mt-3">
              <TaskCard
                task={priorityTask}
                user={user}
                busyId={busyId}
                primary
                onAccept={onAccept}
                onDecline={onDecline}
                onStart={onStart}
                onResumeScoring={onResumeScoring}
              />
            </div>
            {secondaryTasks.length > 0 ? (
              <>
                <h3 className="mt-5 text-sm font-semibold text-slate-600">
                  Also waiting
                </h3>
                <div className="mt-2 grid gap-3">
                  {secondaryTasks.map((task) => (
                    <TaskCard
                      key={task.challenge.id}
                      task={task}
                      user={user}
                      busyId={busyId}
                      primary={false}
                      onAccept={onAccept}
                      onDecline={onDecline}
                      onStart={onStart}
                      onResumeScoring={onResumeScoring}
                    />
                  ))}
                </div>
              </>
            ) : null}
          </>
        ) : (
          <article className="mt-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-sm text-slate-600">
              No referee duty or invitation is waiting on you.
            </p>
            <button
              type="button"
              onClick={() => onOpenChallenge()}
              className="mt-3 min-h-11 rounded-full bg-court px-4 text-sm font-semibold text-white"
            >
              New challenge
            </button>
          </article>
        )}
      </section>

      {live.length > 0 ? (
        <section aria-labelledby="live-heading" className="mt-10">
          <h2
            id="live-heading"
            className="font-display text-xl font-semibold text-ink"
          >
            Live
          </h2>
          <div className="mt-3 grid gap-3">
            {live.map((challenge) => (
              <LiveRow
                key={challenge.id}
                challenge={challenge}
                onOpen={() => onOpenChallenge(challenge.id)}
              />
            ))}
          </div>
        </section>
      ) : null}

      <section aria-labelledby="season-heading" className="mt-10">
        <h2
          id="season-heading"
          className="font-display text-xl font-semibold text-ink"
        >
          Season performance
        </h2>
        {profile.status === "loading" ? (
          <p role="status" className="mt-3 text-base text-slate-500">
            Loading your statistics…
          </p>
        ) : profile.status === "error" ? (
          <SectionError
            message={profile.error ?? "Could not load your statistics."}
            retryLabel="Retry statistics"
            onRetry={onRetryProfile}
          />
        ) : profileData ? (
          profileData.categories.length === 0 ? (
            profileData.matches.length === 0 ? (
              <article className="mt-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="text-base font-semibold text-ink">
                  Start with your first match
                </h3>
                <p className="mt-1 text-base text-slate-600">
                  Accept an invitation or create your first challenge. Your
                  first completed result starts your season rating.
                </p>
              </article>
            ) : (
              <p className="mt-3 text-base text-slate-600">
                No rated categories in this season yet.
              </p>
            )
          ) : (
            <>
              <div
                role="group"
                aria-label="Select category"
                className="mt-3 flex flex-wrap gap-2"
              >
                {profileData.categories.map((category) => {
                  const selected = selectedStats?.category === category.category;
                  return (
                    <button
                      key={category.category}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onSelectCategory(category.category)}
                      className={`min-h-11 rounded-full px-4 text-sm font-semibold ${
                        selected
                          ? "bg-court text-white"
                          : "border border-slate-300 bg-white text-slate-800"
                      }`}
                    >
                      {categoryLabel(category.category)}
                    </button>
                  );
                })}
              </div>
              {selectedStats ? (
                <article className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <h3 className="text-base font-semibold text-ink">
                    {categoryLabel(selectedStats.category)} statistics
                  </h3>
                  <p className="mt-1 text-sm font-medium text-slate-600">
                    {standingText(selectedStats)}
                  </p>
                  <dl className="mt-4 grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-4">
                    <div>
                      <dt className="text-sm text-slate-500">Rating</dt>
                      <dd className="text-xl font-bold text-ink">
                        {Math.round(selectedStats.rating)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-sm text-slate-500">Matches</dt>
                      <dd className="text-xl font-bold text-ink">
                        {selectedStats.matches}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-sm text-slate-500">Wins–Losses</dt>
                      <dd className="text-xl font-bold text-ink">
                        {selectedStats.wins}–{selectedStats.losses}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-sm text-slate-500">Win rate</dt>
                      <dd className="text-xl font-bold text-ink">
                        {Math.round(selectedStats.win_rate * 100)}%
                      </dd>
                    </div>
                  </dl>
                </article>
              ) : null}
            </>
          )
        ) : null}
      </section>

      {recent.length > 0 ? (
        <section aria-labelledby="recent-heading" className="mt-10">
          <h2
            id="recent-heading"
            className="font-display text-xl font-semibold text-ink"
          >
            Recent results
          </h2>
          <ul className="mt-3 divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {recent.map((match) => (
              <RecentResultRow key={match.match_id} match={match} />
            ))}
          </ul>
        </section>
      ) : null}

      {tournaments.status === "loading" ? (
        <p role="status" className="mt-10 text-base text-slate-500">
          Checking for upcoming events…
        </p>
      ) : tournaments.status === "error" ? (
        <div className="mt-10">
          <SectionError
            message={tournaments.error ?? "Could not load upcoming events."}
            retryLabel="Retry events"
            onRetry={onRetryTournaments}
          />
        </div>
      ) : upcoming ? (
        <section aria-labelledby="event-heading" className="mt-10">
          <h2
            id="event-heading"
            className="font-display text-xl font-semibold text-ink"
          >
            Upcoming event
          </h2>
          <article className="mt-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-ball px-3 py-1 text-xs font-bold text-court-deep">
                {EVENT_STATUS_LABELS[upcoming.tournament.status] ??
                  upcoming.tournament.status}
              </span>
              <span className="text-sm font-medium text-slate-500">
                {formatEventDateRange(
                  upcoming.tournament.starts_on,
                  upcoming.tournament.ends_on,
                )}
              </span>
            </div>
            <h3 className="mt-3 break-words font-display text-xl font-bold text-ink">
              {upcoming.tournament.title}
            </h3>
            {upcoming.tournament.venue ? (
              <p className="mt-1 break-words text-base text-slate-600">
                {upcoming.tournament.venue}
              </p>
            ) : null}
            <button
              type="button"
              onClick={() => onOpenTournament(upcoming.tournament.id)}
              className="mt-3 min-h-11 rounded-full bg-court px-4 text-sm font-semibold text-white"
            >
              View event
            </button>
          </article>
        </section>
      ) : null}
    </div>
  );
}

export function PlayerHome({
  user,
  onOpenChallenge,
  onOpenTournament,
}: {
  user: PublicUser;
  onOpenChallenge: (challengeId?: number) => void;
  onOpenTournament: (tournamentId: number) => void;
}) {
  const [challenges, setChallenges] = useState<Loadable<Challenge[]>>({
    status: "loading",
    data: [],
    error: null,
  });
  const [profile, setProfile] = useState<Loadable<PublicProfile | null>>({
    status: "loading",
    data: null,
    error: null,
  });
  const [tournaments, setTournaments] = useState<Loadable<TournamentListItem[]>>(
    {
      status: "loading",
      data: [],
      error: null,
    },
  );
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [scoringMatchId, setScoringMatchId] = useState<number | null>(null);
  const [scoringChallenge, setScoringChallenge] = useState<Challenge | null>(
    null,
  );

  const loadChallenges = useCallback(async () => {
    setChallenges((previous) => ({
      ...previous,
      status: "loading",
      error: null,
    }));
    try {
      const page = await listChallenges({ status: "active", limit: 50 });
      setChallenges({ status: "ready", data: page.challenges, error: null });
    } catch (caught) {
      setChallenges((previous) => ({
        ...previous,
        status: "error",
        error: errorText(caught, "Could not load your matches."),
      }));
    }
  }, []);

  const loadProfile = useCallback(async () => {
    const userId = user.id;
    if (userId === undefined) {
      setProfile({
        status: "error",
        data: null,
        error: "Could not load your statistics.",
      });
      return;
    }
    setProfile((previous) => ({
      ...previous,
      status: "loading",
      error: null,
    }));
    try {
      const next = await getPublicProfile(userId);
      setProfile({ status: "ready", data: next, error: null });
    } catch (caught) {
      setProfile((previous) => ({
        ...previous,
        status: "error",
        error: errorText(caught, "Could not load your statistics."),
      }));
    }
  }, [user.id]);

  const loadTournaments = useCallback(async () => {
    setTournaments((previous) => ({
      ...previous,
      status: "loading",
      error: null,
    }));
    try {
      const next = await listPublicTournaments();
      setTournaments({ status: "ready", data: next, error: null });
    } catch (caught) {
      setTournaments((previous) => ({
        ...previous,
        status: "error",
        error: errorText(caught, "Could not load upcoming events."),
      }));
    }
  }, []);

  useEffect(() => {
    setSelectedCategory(null);
    void loadChallenges();
    void loadProfile();
    void loadTournaments();
  }, [loadChallenges, loadProfile, loadTournaments]);

  async function act(
    challengeId: number,
    action: (id: number) => Promise<unknown>,
  ) {
    setBusyId(challengeId);
    setActionError(null);
    try {
      await action(challengeId);
      await loadChallenges();
    } catch (caught) {
      setActionError(
        errorText(caught, "Something went wrong. Please try again."),
      );
    } finally {
      setBusyId(null);
    }
  }

  async function startAndScore(challenge: Challenge) {
    setBusyId(challenge.id);
    setActionError(null);
    try {
      const updated = await startChallenge(challenge.id);
      await loadChallenges();
      if (updated.match_id !== null) {
        setScoringChallenge(updated);
        setScoringMatchId(updated.match_id);
      }
    } catch (caught) {
      setActionError(errorText(caught, "Could not start the match."));
    } finally {
      setBusyId(null);
    }
  }

  function resumeScoring(challenge: Challenge) {
    const matchId = challenge.match_id ?? challenge.match?.id ?? null;
    if (matchId === null) {
      setActionError("Could not load the match scoring. Please try again.");
      return;
    }
    setActionError(null);
    setScoringChallenge(challenge);
    setScoringMatchId(matchId);
  }

  return (
    <>
      <PlayerHomeView
        user={user}
        challenges={challenges}
        profile={profile}
        tournaments={tournaments}
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        busyId={busyId}
        actionError={actionError}
        onAccept={(challenge) => void act(challenge.id, acceptChallenge)}
        onDecline={(challenge) => void act(challenge.id, declineChallenge)}
        onStart={(challenge) => void startAndScore(challenge)}
        onResumeScoring={resumeScoring}
        onOpenChallenge={onOpenChallenge}
        onOpenTournament={onOpenTournament}
        onRetryChallenges={() => void loadChallenges()}
        onRetryProfile={() => void loadProfile()}
        onRetryTournaments={() => void loadTournaments()}
      />

      {scoringMatchId !== null && scoringChallenge ? (
        <EverydayScoring
          challenge={scoringChallenge}
          matchId={scoringMatchId}
          onClose={() => setScoringMatchId(null)}
          onFinished={async () => {
            setScoringMatchId(null);
            await Promise.all([loadChallenges(), loadProfile()]);
          }}
        />
      ) : null}
    </>
  );
}
