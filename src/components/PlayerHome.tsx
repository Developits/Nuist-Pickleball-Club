import { useEffect, useState } from "react";
import {
  ApiError,
  acceptChallenge,
  declineChallenge,
  getMatchScoring,
  listChallenges,
  startChallenge,
  type Challenge,
  type MatchScoringState,
  type PublicUser,
} from "../api.ts";
import { EverydayScoring } from "./EverydayScoring.tsx";
import { CATEGORY_LABELS, isCategory } from "../lib/category.ts";

function categoryLabel(category: string): string {
  return isCategory(category) ? CATEGORY_LABELS[category] : category;
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

function teamNames(challenge: Challenge, team: number): string {
  return challenge.players
    .filter((p) => p.team === team)
    .map((p) => p.name)
    .join(" + ");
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
          {categoryLabel(challenge.category)} · {teamNames(challenge, 1)} vs{" "}
          {teamNames(challenge, 2)}
        </span>
        <span className="block text-sm text-slate-500">
          {state?.setup
            ? `${state.scores[0]}–${state.scores[1]}${state.servingPlayerId !== null ? ` · Serving ${challenge.players.find((p) => p.id === state.servingPlayerId)?.name ?? ""}` : ""}`
            : "Started"}
        </span>
      </span>
    </button>
  );
}

export function PlayerHome({
  user,
  onOpenChallenge,
}: {
  user: PublicUser;
  onOpenChallenge: (challengeId: number) => void;
}) {
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [scoringMatchId, setScoringMatchId] = useState<number | null>(null);
  const [scoringChallenge, setScoringChallenge] = useState<Challenge | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    listChallenges({ status: "active", limit: 50 })
      .then((page) => {
        if (!cancelled) setChallenges(page.challenges);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load your matches.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function load() {
    try {
      setChallenges(
        (await listChallenges({ status: "active", limit: 50 })).challenges,
      );
      setError(null);
    } catch (caught) {
      setError(errorText(caught, "Could not load your matches."));
    } finally {
      setLoading(false);
    }
  }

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

  async function startAndScore(challenge: Challenge) {
    setBusyId(challenge.id);
    setError(null);
    try {
      const updated = await startChallenge(challenge.id);
      await load();
      if (updated.match_id !== null) {
        setScoringChallenge(updated);
        setScoringMatchId(updated.match_id);
      }
    } catch (caught) {
      setError(errorText(caught, "Could not start the match."));
    } finally {
      setBusyId(null);
    }
  }

  const needsYou = challenges.filter((c) => {
    const me = c.players.find((p) => p.id === user.id);
    const isRef = c.referee?.id === user.id;
    if (c.status === "pending") {
      return (
        (me !== undefined && !me.accepted) ||
        (isRef && !c.referee_accepted)
      );
    }
    if (c.status === "accepted" || c.status === "started") return isRef;
    return false;
  });
  const live = challenges.filter(
    (c) => c.status === "started" && c.referee?.id !== user.id,
  );

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
        {user.name}
      </h1>

      {error ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800">
          {error}
        </p>
      ) : null}

      <h2 className="mt-8 text-xl font-semibold text-ink">Needs you</h2>
      {loading ? (
        <p className="mt-3 text-base text-slate-500">Loading…</p>
      ) : needsYou.length === 0 ? (
        <p className="mt-3 text-base text-slate-600">None.</p>
      ) : (
        <div className="mt-3 grid gap-3">
          {needsYou.map((c) => (
            <div
              key={c.id}
              className="rounded-2xl border border-amber-200 bg-amber-50 p-4"
            >
              <p className="text-base font-semibold text-ink">
                {categoryLabel(c.category)} — {teamNames(c, 1)} vs{" "}
                {teamNames(c, 2)}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {c.status === "pending" ? (
                  <>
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
                  </>
                ) : c.status === "accepted" ? (
                  <button
                    type="button"
                    disabled={busyId === c.id}
                    onClick={() => void startAndScore(c)}
                    className="min-h-11 rounded-full bg-court px-4 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {busyId === c.id ? "Starting…" : "Start match"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyId === c.id}
                    onClick={() => {
                      setScoringChallenge(c);
                      setScoringMatchId(c.match_id ?? c.match?.id ?? null);
                    }}
                    className="min-h-11 rounded-full bg-ball px-4 text-sm font-bold text-court-deep disabled:opacity-50"
                  >
                    Open scoring
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {live.length > 0 ? (
        <>
          <h2 className="mt-10 text-xl font-semibold text-ink">Live</h2>
          <div className="mt-3 grid gap-3">
            {live.map((c) => (
              <LiveRow
                key={c.id}
                challenge={c}
                onOpen={() => onOpenChallenge(c.id)}
              />
            ))}
          </div>
        </>
      ) : null}

      {scoringMatchId !== null && scoringChallenge ? (
        <EverydayScoring
          challenge={scoringChallenge}
          matchId={scoringMatchId}
          onClose={() => setScoringMatchId(null)}
          onFinished={async () => {
            setScoringMatchId(null);
            await load();
          }}
        />
      ) : null}
    </div>
  );
}
