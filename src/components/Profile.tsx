import { useEffect, useRef, useState } from "react";
import {
  ApiError,
  getPublicProfile,
  type ProfileCategory,
  type PublicProfile,
} from "../api.ts";
import { CATEGORY_LABELS, isCategory, type Category } from "../lib/category.ts";
import { PROVISIONAL_MATCH_THRESHOLD } from "../lib/rating.ts";
import { SEASON_TIME_ZONE } from "../lib/season.ts";
import { mergeProfileMatchPage } from "../lib/profileHistory.ts";

function categoryLabel(category: string): string {
  return isCategory(category) ? CATEGORY_LABELS[category as Category] : category;
}

function teamText(
  players: { name: string; team: number }[],
  team: number,
): string {
  return players
    .filter((player) => player.team === team)
    .map((player) => player.name)
    .join(" + ");
}

function standingText(category: ProfileCategory): string {
  if (category.tier === "provisional") {
    return `Provisional · ${Math.min(category.matches, PROVISIONAL_MATCH_THRESHOLD)} of ${PROVISIONAL_MATCH_THRESHOLD} matches`;
  }
  return typeof category.rank === "number" && category.rank > 0
    ? `Rank #${category.rank}`
    : "Rank unavailable";
}

function formatMatchDate(value: string | null): string | null {
  if (value === null) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: SEASON_TIME_ZONE,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function matchOutcome(match: PublicProfile["matches"][number]): string {
  if (match.status === "voided") {
    return `Voided${match.void_reason ? `: ${match.void_reason}` : ""}`;
  }
  if (match.won === true) return "Won";
  if (match.won === false) return "Lost";
  return match.status;
}

const groupClass =
  "mt-3 divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm";

export interface ProfileViewProps {
  profile: PublicProfile | null;
  loading: boolean;
  error: string | null;
  onBack?: () => void;
  onRetry: () => void;
  loadingMore?: boolean;
  loadMoreError?: string | null;
  onLoadMore?: () => void;
}

export function ProfileView({
  profile,
  loading,
  error,
  onBack,
  onRetry,
  loadingMore = false,
  loadMoreError = null,
  onLoadMore,
}: ProfileViewProps) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      {onBack ? (
        <button
          type="button"
          onClick={onBack}
          className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold text-slate-800"
        >
          ← Leaderboard
        </button>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800"
        >
          <span>{error}</span>
          <button
            type="button"
            aria-label="Retry profile"
            onClick={onRetry}
            className="min-h-11 rounded-full border border-red-300 bg-white px-4 text-sm font-semibold text-red-800"
          >
            Retry
          </button>
        </div>
      ) : null}

      {loading ? (
        <div className="mt-6 grid gap-2" aria-label="Loading profile">
          <div className="h-9 w-48 animate-pulse rounded-lg bg-slate-200/70" />
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              className="h-[60px] animate-pulse rounded-2xl bg-slate-200/70"
            />
          ))}
        </div>
      ) : profile ? (
        <>
          <h1
            className={`break-words font-display text-3xl font-bold tracking-tight text-ink ${onBack ? "mt-6" : ""}`}
          >
            {profile.player.name}
          </h1>
          <p className="mt-1 break-words text-base text-slate-500">
            {profile.player.student_id} ·{" "}
            {profile.player.gender === "male" ? "Male" : "Female"}
          </p>

          <p className="mt-8 text-sm font-semibold text-slate-500">
            Current season
          </p>
          <h2 className="break-words font-display text-xl font-semibold text-ink">
            {profile.currentSeason.label}
          </h2>
          {profile.categories.length === 0 ? (
            <p className="mt-2 text-base text-slate-600">
              No rated categories in this season yet.
            </p>
          ) : (
              <ul className={groupClass}>
                {profile.categories.map((category) => (
                  <li
                    key={category.category}
                    className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <span className="min-w-0">
                      <span className="block break-words text-[15px] font-semibold text-ink">
                        {categoryLabel(category.category)}
                      </span>
                      <span className="block text-sm text-slate-500">
                        {standingText(category)}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums sm:text-right">
                      <span className="text-base font-bold text-ink">
                        {Math.round(category.rating)}
                      </span>
                      <span className="text-sm text-slate-600">
                        {" "}
                        · {category.matches} matches · {category.wins}W–
                        {category.losses}L · {Math.round(category.win_rate * 100)}
                        %
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
          )}

          {profile.archivedSeasons.length > 0 ? (
            <>
              <h2 className="mt-10 font-display text-xl font-semibold text-ink">
                Archived seasons
              </h2>
              <div className="mt-3 grid gap-3">
                {profile.archivedSeasons.map((archived) => (
                  <article
                    key={archived.season.id ?? archived.season.label}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <h3 className="break-words text-[15px] font-semibold text-ink">
                      {archived.season.label}
                    </h3>
                    {archived.categories.length === 0 ? (
                      <p className="mt-2 text-sm text-slate-600">
                        No archived ratings.
                      </p>
                    ) : (
                      <ul className="mt-2 grid gap-2">
                        {archived.categories.map((category) => (
                          <li
                            key={category.category}
                            className="flex flex-col gap-1 text-sm text-slate-600 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3"
                          >
                            <span className="min-w-0 break-words">
                              {categoryLabel(category.category)}
                            </span>
                            <span className="shrink-0 tabular-nums sm:text-right">
                              {Math.round(category.rating)} ·{" "}
                              {category.matches} matches · {category.wins}W–
                              {category.losses}L ·{" "}
                              {Math.round(category.win_rate * 100)}%
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </article>
                ))}
              </div>
            </>
          ) : null}

          <h2 className="mt-10 font-display text-xl font-semibold text-ink">
            Match history
          </h2>
          {profile.matches.length === 0 ? (
            <p className="mt-2 text-base text-slate-600">
              No finished matches yet.
            </p>
          ) : (
            <>
            <ul className={groupClass}>
              {profile.matches.map((match) => {
                const date = formatMatchDate(match.submitted_at);
                return (
                  <li
                    key={match.match_id}
                    data-match-id={match.match_id}
                    className="px-4 py-3"
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-[15px] font-semibold text-ink">
                          {categoryLabel(match.category)} ·{" "}
                          {teamText(match.players, 1)} vs{" "}
                          {teamText(match.players, 2)}
                        </p>
                        <p className="mt-1 text-sm text-slate-500">
                          Match #{match.match_id}
                          {date ? ` · ${date}` : ""}
                        </p>
                        <p
                          className={`mt-1 break-words text-sm font-medium ${
                            match.status === "voided"
                              ? "text-red-700"
                              : match.won
                                ? "text-emerald-700"
                                : "text-slate-600"
                          }`}
                        >
                          {matchOutcome(match)}
                        </p>
                      </div>
                      <p className="shrink-0 text-sm font-bold tabular-nums text-slate-700 sm:text-right">
                        {match.team1_score !== null &&
                        match.team2_score !== null
                          ? `${match.team1_score}–${match.team2_score}`
                          : "—"}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
              <p role="status" className="mt-2 text-sm text-slate-500">
                Showing {profile.matches.length} of {profile.matchPagination.total} matches
              </p>
              {loadMoreError ? (
                <div
                  role="alert"
                  className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800"
                >
                  <span>{loadMoreError}</span>
                  <button
                    type="button"
                    aria-label="Retry loading more matches"
                    onClick={onLoadMore}
                    disabled={loadingMore}
                    className="min-h-11 rounded-full border border-red-300 bg-white px-4 text-sm font-semibold text-red-800 disabled:opacity-60"
                  >
                    Retry
                  </button>
                </div>
              ) : profile.matchPagination.hasMore ? (
                <button
                  type="button"
                  onClick={onLoadMore}
                  disabled={loadingMore}
                  aria-busy={loadingMore}
                  className="mt-3 min-h-11 w-full rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-ink disabled:opacity-60"
                >
                  {loadingMore ? "Loading…" : "Load more"}
                </button>
              ) : null}
            </>
          )}

          <h2 className="mt-10 font-display text-xl font-semibold text-ink">
            Trophies
          </h2>
          {profile.trophies.length === 0 ? (
            <p className="mt-2 text-base text-slate-600">No trophies yet.</p>
          ) : (
            <ul className={groupClass}>
              {profile.trophies.map((trophy, index) => (
                <li
                  key={`${trophy.tournamentId}-${trophy.category}-${index}`}
                  className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-3"
                >
                  <span className="w-fit shrink-0 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">
                    {trophy.placement === "champion"
                      ? "Champion"
                      : trophy.placement === "runner_up"
                        ? "Runner-up"
                        : "3rd place"}
                  </span>
                  <span className="min-w-0 flex-1 break-words text-[15px] font-semibold text-ink">
                    {trophy.tournamentTitle}
                  </span>
                  <span className="shrink-0 break-words text-sm text-slate-500 sm:text-right">
                    {categoryLabel(trophy.category)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </div>
  );
}

function PlayerProfileLoader({
  userId,
  onBack,
}: {
  userId: number;
  onBack?: () => void;
}) {
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const activeUserId = useRef<number | null>(userId);

  useEffect(() => {
    activeUserId.current = userId;
    return () => {
      activeUserId.current = null;
    };
  }, [userId]);

  useEffect(() => {
    let cancelled = false;
    getPublicProfile(userId)
      .then((result) => {
        if (!cancelled) setProfile(result);
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setProfile(null);
          setError(
            caught instanceof ApiError
              ? caught.message
              : "Could not load the player profile.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, attempt]);

  function retry() {
    setLoading(true);
    setError(null);
    setLoadingMore(false);
    setLoadMoreError(null);
    setAttempt((current) => current + 1);
  }

  async function loadMore() {
    if (
      !profile ||
      loadingMore ||
      !profile.matchPagination.hasMore ||
      profile.matchPagination.nextOffset === null
    ) {
      return;
    }
    const requestedUserId = userId;
    const nextOffset = profile.matchPagination.nextOffset;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const next = await getPublicProfile(requestedUserId, { offset: nextOffset });
      if (activeUserId.current !== requestedUserId) return;
      const updated = mergeProfileMatchPage(profile, next) ??
        await getPublicProfile(requestedUserId);
      if (activeUserId.current === requestedUserId) setProfile(updated);
    } catch (caught: unknown) {
      if (activeUserId.current !== requestedUserId) return;
      setLoadMoreError(
        caught instanceof ApiError
          ? caught.message
          : "Could not load more matches.",
      );
    } finally {
      if (activeUserId.current === requestedUserId) {
        setLoadingMore(false);
      }
    }
  }

  return (
    <ProfileView
      profile={profile}
      loading={loading}
      error={error}
      onBack={onBack}
      onRetry={retry}
      loadingMore={loadingMore}
      loadMoreError={loadMoreError}
      onLoadMore={loadMore}
    />
  );
}

export function PlayerProfileView({
  userId,
  onBack,
}: {
  userId: number;
  onBack?: () => void;
}) {
  return <PlayerProfileLoader key={userId} userId={userId} onBack={onBack} />;
}
