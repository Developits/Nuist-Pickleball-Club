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

export function PlayerProfileView({
  userId,
  onBack,
}: {
  userId: number;
  onBack: () => void;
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
      <button
        type="button"
        onClick={onBack}
        className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold text-slate-800"
      >
        ← Leaderboard
      </button>

      {error ? (
        <p role="alert" className="mt-6 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800">
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="mt-6 text-base text-slate-500">Loading…</p>
      ) : profile ? (
        <>
          <h1 className="mt-6 text-3xl font-bold tracking-tight text-slate-900">
            {profile.player.name}
          </h1>
          <p className="mt-1 text-base text-slate-500">
            {profile.player.student_id} ·{" "}
            {profile.player.gender === "male" ? "Male" : "Female"}
          </p>

          <h2 className="mt-8 text-xl font-semibold text-slate-900">
            {profile.currentSeason.label} season
          </h2>
          {profile.categories.length === 0 ? (
            <p className="mt-2 text-base text-slate-600">
              No rated matches this season yet.
            </p>
          ) : (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {profile.categories.map((c) => (
                <div
                  key={c.category}
                  className="rounded-2xl border border-slate-200 bg-slate-50 p-4"
                >
                  <p className="text-base font-semibold text-slate-900">
                    {categoryLabel(c.category)}
                  </p>
                  <p className="mt-2 text-3xl font-bold text-slate-900">
                    {Math.round(c.rating)}
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    {c.tier === "ranked" ? `Rank #${c.rank}` : "Provisional"} ·{" "}
                    {c.matches} matches · {c.wins}W–{c.losses}L (
                    {Math.round(c.win_rate * 100)}%)
                  </p>
                </div>
              ))}
            </div>
          )}

          {profile.archivedSeasons.length > 0 ? (
            <>
              <h2 className="mt-10 text-xl font-semibold text-slate-900">
                Archived seasons
              </h2>
              <div className="mt-3 grid gap-4">
                {profile.archivedSeasons.map((archived) => (
                  <div
                    key={archived.season.id ?? archived.season.label}
                    className="rounded-2xl border border-slate-200 p-4"
                  >
                    <p className="text-base font-semibold text-slate-900">
                      {archived.season.label}
                    </p>
                    {archived.categories.map((c) => (
                      <p key={c.category} className="mt-1 text-base text-slate-600">
                        {categoryLabel(c.category)}: {Math.round(c.rating)} ·{" "}
                        {c.matches} matches · {c.wins}W–{c.losses}L (
                        {Math.round(c.win_rate * 100)}%)
                      </p>
                    ))}
                  </div>
                ))}
              </div>
            </>
          ) : null}

          <h2 className="mt-10 text-xl font-semibold text-slate-900">
            Match history
          </h2>
          {profile.matches.length === 0 ? (
            <p className="mt-2 text-base text-slate-600">
              No completed matches yet.
            </p>
          ) : (
            <ul className="mt-3 grid gap-2">
              {profile.matches.map((m) => (
                <li
                  key={m.match_id}
                  className="rounded-xl border border-slate-200 px-4 py-3"
                >
                  <p className="text-base font-semibold text-slate-900">
                    {categoryLabel(m.category)}{" "}
                    <span className="font-normal text-slate-500">
                      {m.status === "voided"
                        ? "· Voided"
                        : m.won
                          ? "· Won"
                          : "· Lost"}
                    </span>
                  </p>
                  <p className="mt-1 text-base text-slate-600">
                    {teamText(m.players, 1)} vs {teamText(m.players, 2)}
                    {m.team1_score !== null && m.team2_score !== null
                      ? ` — ${m.team1_score}–${m.team2_score}`
                      : ""}
                  </p>
                  {m.void_reason ? (
                    <p className="mt-1 text-sm text-red-700">
                      Voided: {m.void_reason}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}

          <h2 className="mt-10 text-xl font-semibold text-slate-900">
            Tournament trophies
          </h2>
          {profile.trophies.length === 0 ? (
            <p className="mt-2 text-base text-slate-600">
              No tournament trophies yet. Supervisor-run tournaments will
              appear here.
            </p>
          ) : (
            <ul className="mt-3 grid gap-2">
              {profile.trophies.map((trophy, i) => (
                <li
                  key={`${trophy.tournamentId}-${trophy.category}-${i}`}
                  className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3"
                >
                  <p className="text-base font-semibold text-slate-900">
                    {trophy.placement === "champion"
                      ? "Champion"
                      : trophy.placement === "runner_up"
                        ? "Runner-up"
                        : "3rd place"}{" "}
                    — {trophy.tournamentTitle}
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    {categoryLabel(trophy.category)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </div>
  );
}
