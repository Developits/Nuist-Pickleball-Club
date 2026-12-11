import { useState } from "react";
import {
  ApiError,
  declareWalkover,
  recordRally,
  startFixture,
  undoRally,
  type PublicUser,
  type TournamentFixture,
} from "../api.ts";
import type { MatchScoringState } from "../lib/scoring.ts";

function errorText(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

function teamNames(fixture: TournamentFixture, team: number): string {
  const players = team === 1 ? fixture.team1 : fixture.team2;
  if (players.length > 0) return players.map((p) => p.name).join(" + ");
  const source = team === 1 ? fixture.team1_source : fixture.team2_source;
  return source?.label ?? "TBD";
}

export function RefereeScoring({
  fixture,
  user,
  onChanged,
}: {
  fixture: TournamentFixture;
  user: PublicUser;
  onChanged: () => Promise<void> | void;
}) {
  const [firstServingTeam, setFirstServingTeam] = useState<1 | 2>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showWalkover, setShowWalkover] = useState(false);

  if (fixture.referee_id !== user.id) {
    return null;
  }

  const state = (fixture.state ?? null) as MatchScoringState | null;
  const currentGame = state ? state.games[state.currentGameIndex] : undefined;
  const serving =
    state && currentGame
      ? {
          team: currentGame.servingTeam,
          player:
            (currentGame.servingTeam === 1 ? fixture.team1 : fixture.team2)[
              currentGame.serverIndex
            ]?.name ?? "",
          serverNumber: currentGame.serverIndex + 1,
        }
      : null;

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await onChanged();
    } catch (caught) {
      setError(errorText(caught, "Could not update the score. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 rounded-xl bg-white p-4">
      <p className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
        Referee controls
      </p>
      {error ? (
        <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-base text-red-800">
          {error}
        </p>
      ) : null}

      {fixture.status === "scheduled" ? (
        <div className="mt-3 grid gap-3">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
            First serving team
            <select
              className="min-h-11 rounded-lg border border-slate-300 px-3 text-base"
              value={firstServingTeam}
              onChange={(e) => setFirstServingTeam(Number(e.target.value) as 1 | 2)}
            >
              <option value={1}>Team 1 — {teamNames(fixture, 1)}</option>
              <option value={2}>Team 2 — {teamNames(fixture, 2)}</option>
            </select>
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(() => startFixture(fixture.id, firstServingTeam))}
            className="min-h-12 rounded-full bg-court px-5 text-base font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Starting…" : "Start match"}
          </button>
        </div>
      ) : null}

      {state && currentGame ? (
        <div className="mt-3 rounded-2xl bg-court-deep px-4 py-5 text-white" aria-live="polite">
          <p className="text-center font-display text-5xl font-bold tabular-nums">
            {currentGame.scores[0]} – {currentGame.scores[1]}
          </p>
          <p className="mt-2 text-center text-base text-ball">
            {state.complete
              ? `Match won by Team ${state.winner}`
              : currentGame.winner !== null
                ? `Game ${state.currentGameIndex + 1} to Team ${currentGame.winner} — next rally starts the next game`
                : `Serving: ${serving?.player} (Team ${serving?.team}, server ${serving?.serverNumber})`}
            {` · Games ${state.gamesWon[0]}–${state.gamesWon[1]}`}
          </p>
          {fixture.status === "live" ? (
            <>
              <div className="mt-4 grid gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run(() => recordRally(fixture.id, 1))}
                  className="min-h-24 rounded-2xl bg-court px-4 text-xl font-bold text-white disabled:opacity-50"
                >
                  Team 1 rally
                  <span className="block text-sm font-medium text-slate-300">
                    {teamNames(fixture, 1)}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run(() => recordRally(fixture.id, 2))}
                  className="min-h-24 rounded-2xl border-2 border-court bg-white px-4 text-xl font-bold text-ink disabled:opacity-50"
                >
                  Team 2 rally
                  <span className="block text-sm font-medium text-slate-500">
                    {teamNames(fixture, 2)}
                  </span>
                </button>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(() => undoRally(fixture.id))}
                className="mt-3 min-h-11 w-full rounded-full border border-slate-300 px-4 text-sm font-semibold disabled:opacity-50"
              >
                Undo last rally
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      {(fixture.status === "scheduled" || fixture.status === "live") && (
        <div className="mt-3">
          {!showWalkover ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setShowWalkover(true)}
              className="min-h-11 w-full rounded-full border border-red-300 px-4 text-sm font-semibold text-red-700 disabled:opacity-50"
            >
              Declare walkover…
            </button>
          ) : (
            <div className="grid gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(() => declareWalkover(fixture.id, { winnerTeam: 1 }))
                }
                className="min-h-11 rounded-full bg-red-700 px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                Team 1 wins by walkover
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(() => declareWalkover(fixture.id, { winnerTeam: 2 }))
                }
                className="min-h-11 rounded-full bg-red-700 px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                Team 2 wins by walkover
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(() => declareWalkover(fixture.id, { doubleWalkover: true }))
                }
                className="min-h-11 rounded-full border border-red-300 px-4 text-sm font-semibold text-red-700 disabled:opacity-50"
              >
                Double walkover (both no-show)
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowWalkover(false)}
                className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
