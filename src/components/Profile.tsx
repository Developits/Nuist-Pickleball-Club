import { useEffect, useState } from "react";
import {
  ApiError,
  getPublicProfile,
  type PublicProfile,
} from "../api.ts";
import { CATEGORY_LABELS, isCategory, type Category } from "../lib/category.ts";

function categoryLabel(category: string): string {
  return isCategory(category) ? CATEGORY_LABELS[category as Category] : category;
}

function teamText(
  players: { name: string; team: number }[],
  team: number,
): string {
  return players
    .filter((p) => p.team === team)
    .map((p) => p.name)
    .join(" + ");
}

const groupClass =
  "mt-3 divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm";

export function PlayerProfileView({
  userId,
  onBack,
}: {
  userId: number;
  onBack?: () => void;
}) {
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getPublicProfile(userId)
      .then((result) => {
        if (!cancelled) {
          setProfile(result);
          setError(null);
        }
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
  }, [userId]);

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
        <p role="alert" className="mt-6 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800">
          {error}
        </p>
      ) : null}

      {loading ? (
        <div className="mt-6 grid gap-2" aria-label="Loading profile">
          <div className="h-9 w-48 animate-pulse rounded-lg bg-slate-200/70" />
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-[60px] animate-pulse rounded-2xl bg-slate-200/70"
            />
          ))}
        </div>
      ) : profile ? (
        <>
          <h1
            className={`font-display text-3xl font-bold tracking-tight text-ink ${onBack ? "mt-6" : ""}`}
          >
            {profile.player.name}
          </h1>
          <p className="mt-1 text-base text-slate-500">
            {profile.player.student_id} ·{" "}
            {profile.player.gender === "male" ? "Male" : "Female"}
          </p>

          <h2 className="mt-8 text-xl font-semibold text-ink">
            {profile.currentSeason.label}
          </h2>
          {profile.categories.length === 0 ? (
            <p className="mt-2 text-base text-slate-600">None yet.</p>
          ) : (
            <div className={groupClass}>
              {profile.categories.map((c) => (
                <div key={c.category} className="flex items-center gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-ink">
                      {categoryLabel(c.category)}
                    </span>
                    <span className="block text-sm text-slate-500">
                      {c.tier === "ranked" ? `Rank #${c.rank}` : "Provisional"}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums">
                    <span className="text-base font-bold text-ink">
                      {Math.round(c.rating)}
                    </span>{" "}
                    <span className="text-sm text-slate-500">
                      ({c.wins}W–{c.losses}L · {Math.round(c.win_rate * 100)}%)
                    </span>
                  </span>
                </div>
              ))}
            </div>
          )}

          {profile.archivedSeasons.length > 0 ? (
            <>
              <h2 className="mt-10 text-xl font-semibold text-ink">
                Archived seasons
              </h2>
              <div className={groupClass}>
                {profile.archivedSeasons.map((archived) => (
                  <div
                    key={archived.season.id ?? archived.season.label}
                    className="px-4 py-3"
                  >
                    <p className="text-[15px] font-semibold text-ink">
                      {archived.season.label}
                    </p>
                    {archived.categories.map((c) => (
                      <p
                        key={c.category}
                        className="mt-1 flex items-baseline justify-between gap-3 text-sm text-slate-600"
                      >
                        <span className="min-w-0 flex-1 truncate">
                          {categoryLabel(c.category)}
                        </span>
                        <span className="shrink-0 tabular-nums">
                          {Math.round(c.rating)} ({c.wins}W–{c.losses}L ·{" "}
                          {Math.round(c.win_rate * 100)}%)
                        </span>
                      </p>
                    ))}
                  </div>
                ))}
              </div>
            </>
          ) : null}

          <h2 className="mt-10 text-xl font-semibold text-ink">
            Match history
          </h2>
          {profile.matches.length === 0 ? (
            <p className="mt-2 text-base text-slate-600">None yet.</p>
          ) : (
            <ul className={groupClass}>
              {profile.matches.map((m) => (
                <li key={m.match_id} className="px-4 py-3">
                  <p className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">
                      {categoryLabel(m.category)} · {teamText(m.players, 1)} vs{" "}
                      {teamText(m.players, 2)}
                    </span>
                    <span className="shrink-0 text-sm font-bold tabular-nums text-slate-600">
                      {m.team1_score !== null && m.team2_score !== null
                        ? `${m.team1_score}–${m.team2_score}`
                        : ""}
                    </span>
                  </p>
                  <p
                    className={`mt-0.5 text-sm font-medium ${
                      m.status === "voided"
                        ? "text-red-700"
                        : m.won
                          ? "text-emerald-700"
                          : "text-slate-500"
                    }`}
                  >
                    {m.status === "voided"
                      ? `Voided${m.void_reason ? `: ${m.void_reason}` : ""}`
                      : m.won
                        ? "Won"
                        : "Lost"}
                  </p>
                </li>
              ))}
            </ul>
          )}

          <h2 className="mt-10 text-xl font-semibold text-ink">Trophies</h2>
          {profile.trophies.length === 0 ? (
            <p className="mt-2 text-base text-slate-600">None yet.</p>
          ) : (
            <ul className={groupClass}>
              {profile.trophies.map((trophy, i) => (
                <li
                  key={`${trophy.tournamentId}-${trophy.category}-${i}`}
                  className="flex items-center gap-3 px-4 py-3"
                >
                  <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">
                    {trophy.placement === "champion"
                      ? "Champion"
                      : trophy.placement === "runner_up"
                        ? "Runner-up"
                        : "3rd place"}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">
                    {trophy.tournamentTitle}
                  </span>
                  <span className="shrink-0 text-sm text-slate-500">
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
