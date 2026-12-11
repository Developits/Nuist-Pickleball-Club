import { useEffect, useState } from "react";
import {
  ApiError,
  acceptChallenge,
  declineChallenge,
  getPublicProfile,
  listChallenges,
  type Challenge,
  type PublicProfile,
  type PublicUser,
} from "../api.ts";
import { CATEGORY_LABELS, isCategory, type Category } from "../lib/category.ts";

function categoryLabel(category: string): string {
  return isCategory(category) ? CATEGORY_LABELS[category as Category] : category;
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

export function PlayerHome({
  user,
  onViewChallenges,
}: {
  user: PublicUser;
  onViewChallenges: () => void;
}) {
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  async function load() {
    const [challengesResult, profileResult] = await Promise.allSettled([
      listChallenges({ status: "active", limit: 50 }),
      getPublicProfile(user.id!),
    ]);
    if (challengesResult.status === "fulfilled") {
      setChallenges(challengesResult.value.challenges);
    }
    if (profileResult.status === "fulfilled") {
      setProfile(profileResult.value);
    }
    if (
      challengesResult.status === "rejected" &&
      profileResult.status === "rejected"
    ) {
      setError("Could not load your home. Please try again.");
    } else {
      setError(null);
    }
    setLoading(false);
  }

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([listChallenges({ status: "active", limit: 50 }), getPublicProfile(user.id!)])
      .then(([challengesResult, profileResult]) => {
        if (cancelled) return;
        if (challengesResult.status === "fulfilled") {
          setChallenges(challengesResult.value.challenges);
        }
        if (profileResult.status === "fulfilled") {
          setProfile(profileResult.value);
        }
        if (
          challengesResult.status === "rejected" &&
          profileResult.status === "rejected"
        ) {
          setError("Could not load your home. Please try again.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // user.id is stable for a signed-in session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function act(
    challengeId: number,
    action: (id: number) => Promise<unknown>,
  ) {
    setBusyId(challengeId);
    setError(null);
    try {
      await action(challengeId);
      await load();
    } catch (caught) {
      setError(errorText(caught, "Something went wrong. Please try again."));
    } finally {
      setBusyId(null);
    }
  }

  const needsAcceptance = challenges.filter((c) => {
    if (c.status !== "pending") return false;
    const me = c.players.find((p) => p.id === user.id);
    return (
      (me !== undefined && !me.accepted) ||
      (c.referee?.id === user.id && !c.referee_accepted)
    );
  });
  const upNext = challenges.filter(
    (c) => c.status === "accepted" || c.status === "started",
  );

  const teamNames = (c: Challenge, team: number) =>
    c.players
      .filter((p) => p.team === team)
      .map((p) => p.name)
      .join(" + ");

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
        Welcome, {user.name}
      </h1>

      {error ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800">
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="mt-6 text-base text-slate-500">Loading…</p>
      ) : (
        <>
          <section className="mt-8">
            <h2 className="text-xl font-semibold text-ink">
              Needs your acceptance
            </h2>
            {needsAcceptance.length === 0 ? (
              <p className="mt-2 text-base text-slate-600">
                Nothing waiting on you right now.
              </p>
            ) : (
              <div className="mt-3 grid gap-3">
                {needsAcceptance.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-2xl border border-amber-200 bg-amber-50 p-4"
                  >
                    <p className="text-base font-semibold text-ink">
                      {categoryLabel(c.category)} — {teamNames(c, 1)} vs{" "}
                      {teamNames(c, 2)}
                    </p>
                    <p className="mt-1 text-sm text-slate-600">
                      Referee: {c.referee?.name ?? "—"} · Expires{" "}
                      {new Date(c.expires_at).toLocaleString()}
                    </p>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => void act(c.id, acceptChallenge)}
                        className="min-h-11 rounded-full bg-court px-4 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        {busyId === c.id ? "Working…" : "Accept"}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => void act(c.id, declineChallenge)}
                        className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold disabled:opacity-50"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="mt-10">
            <h2 className="text-xl font-semibold text-ink">
              Up next & live
            </h2>
            {upNext.length === 0 ? (
              <p className="mt-2 text-base text-slate-600">
                No matches ready to start right now.
              </p>
            ) : (
              <div className="mt-3 grid gap-3">
                {upNext.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 p-4"
                  >
                    <div>
                      <p className="text-base font-semibold text-ink">
                        {categoryLabel(c.category)} — {teamNames(c, 1)} vs{" "}
                        {teamNames(c, 2)}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
                        {c.status === "started" ? (
                          <span className="animate-pulse rounded-full bg-ball px-2.5 py-0.5 text-xs font-bold tracking-wide text-court-deep uppercase">
                            Live
                          </span>
                        ) : null}
                        {c.status === "started"
                          ? "Live now"
                          : "Ready to start"}
                        {c.referee?.id === user.id
                          ? " · You are the referee"
                          : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onViewChallenges}
                      className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold"
                    >
                      Open in Challenges
                    </button>
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={onViewChallenges}
              className="mt-4 min-h-11 rounded-full bg-court px-5 text-sm font-semibold text-white"
            >
              View all challenges
            </button>
          </section>

          <section className="mt-10">
            <h2 className="text-xl font-semibold text-ink">
              Your rankings
              {profile ? ` — ${profile.currentSeason.label}` : ""}
            </h2>
            {!profile || profile.categories.length === 0 ? (
              <p className="mt-2 text-base text-slate-600">
                No rated matches yet this season. Play 5 matches in a
                category to become ranked in it.
              </p>
            ) : (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {profile.categories.map((c) => (
                  <div
                    key={c.category}
                    className="rounded-2xl border border-slate-200 bg-white p-4"
                  >
                    <p className="text-base font-semibold text-ink">
                      {categoryLabel(c.category)}
                    </p>
                    <p className="mt-2 font-display text-3xl font-bold text-ink tabular-nums">
                      {Math.round(c.rating)}
                    </p>
                    <p className="mt-1 text-sm text-slate-600">
                      {c.tier === "ranked" ? `Rank #${c.rank}` : "Provisional"}{" "}
                      · {c.matches} matches · {c.wins}W–{c.losses}L (
                      {Math.round(c.win_rate * 100)}%)
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="mt-10">
            <h2 className="text-xl font-semibold text-ink">
              Recent results
            </h2>
            {!profile || profile.matches.length === 0 ? (
              <p className="mt-2 text-base text-slate-600">
                No completed matches yet.
              </p>
            ) : (
              <ul className="mt-3 grid gap-2">
                {profile.matches.slice(0, 5).map((m) => (
                  <li
                    key={m.match_id}
                    className="rounded-xl border border-slate-200 px-4 py-3"
                  >
                    <p className="text-base font-semibold text-ink">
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
                      {m.players
                        .filter((p) => p.team === 1)
                        .map((p) => p.name)
                        .join(" + ")}{" "}
                      vs{" "}
                      {m.players
                        .filter((p) => p.team === 2)
                        .map((p) => p.name)
                        .join(" + ")}
                      {m.team1_score !== null && m.team2_score !== null
                        ? ` — ${m.team1_score}–${m.team2_score}`
                        : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
