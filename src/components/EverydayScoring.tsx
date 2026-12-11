import { useEffect, useState } from "react";
import {
  ApiError,
  getMatchScoring,
  postMatchRally,
  postMatchSetup,
  postMatchUndo,
  submitScore,
  type Challenge,
  type MatchScoringState,
} from "../api.ts";
import { CATEGORY_LABELS, isCategory } from "../lib/category.ts";

type Team = 1 | 2;

function otherTeam(team: Team): Team {
  return team === 1 ? 2 : 1;
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

function categoryLabel(category: string): string {
  return isCategory(category) ? CATEGORY_LABELS[category] : category;
}

const bigButton =
  "min-h-14 rounded-full px-5 text-base font-bold disabled:opacity-50";
const choiceButton = (selected: boolean) =>
  `min-h-12 rounded-full px-4 text-base font-semibold ${
    selected
      ? "bg-court text-white"
      : "border border-slate-300 bg-white text-ink"
  }`;

export function EverydayScoring({
  challenge,
  matchId,
  onClose,
  onFinished,
}: {
  challenge: Challenge;
  matchId: number;
  onClose: () => void;
  onFinished: () => Promise<void>;
}) {
  const [scoring, setScoring] = useState<MatchScoringState | null>(null);
  const [showSwitchModal, setShowSwitchModal] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Toss wizard (local until Start game posts the setup once).
  const [step, setStep] = useState<"toss" | "choice" | "side" | "servers">("toss");
  const [callTeam, setCallTeam] = useState<Team | null>(null);
  const [flipResult, setFlipResult] = useState<"heads" | "tails" | null>(null);
  const [flipping, setFlipping] = useState(false);
  const [choice, setChoice] = useState<"serve" | "side" | null>(null);
  const [sidePick, setSidePick] = useState<"left" | "right" | null>(null);
  const [firstServer1, setFirstServer1] = useState<number | null>(null);
  const [firstServer2, setFirstServer2] = useState<number | null>(null);

  const team1Players = challenge.players.filter((p) => p.team === 1);
  const team2Players = challenge.players.filter((p) => p.team === 2);
  const teamName = (team: Team) =>
    (team === 1 ? team1Players : team2Players).map((p) => p.name).join(" + ");
  const playerName = (userId: number) =>
    challenge.players.find((p) => p.id === userId)?.name ?? "—";

  const tossWinner: Team | null =
    callTeam !== null && flipResult !== null
      ? flipResult === "heads"
        ? callTeam
        : otherTeam(callTeam)
      : null;

  const firstServingTeam: Team | null =
    tossWinner !== null && choice !== null
      ? choice === "serve"
        ? tossWinner
        : otherTeam(tossWinner)
      : null;

  const team1Side: "left" | "right" | null =
    tossWinner !== null && choice !== null && sidePick !== null
      ? choice === "serve"
        ? // Loser picked their side; Team 1 gets the opposite if loser is Team 2.
          otherTeam(tossWinner) === 1
          ? sidePick
          : sidePick === "left"
            ? "right"
            : "left"
        : // Winner picked their side.
          tossWinner === 1
          ? sidePick
          : sidePick === "left"
            ? "right"
            : "left"
      : null;

  // Fullscreen + landscape lock while scoring (best-effort; the layout also
  // works in portrait), released on close.
  useEffect(() => {
    const doc = document.documentElement;
    doc
      .requestFullscreen?.()
      .then(() => {
        const orientation = screen.orientation as unknown as {
          lock?: (value: string) => Promise<void>;
        };
        return orientation.lock?.("landscape").catch(() => undefined);
      })
      .catch(() => undefined);
    return () => {
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => undefined);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    getMatchScoring(matchId)
      .then((state) => {
        if (!cancelled) setScoring(state);
      })
      .catch((caught: unknown) => {
        if (!cancelled)
          setLoadError(errorText(caught, "Could not load live scoring."));
      });
    return () => {
      cancelled = true;
    };
  }, [matchId]);

  // Keep the screen awake during live play where supported.
  const inLiveStep = scoring?.setup !== null && scoring !== null;
  useEffect(() => {
    if (!inLiveStep) return;
    const nav = navigator as unknown as {
      wakeLock?: { request: (type: string) => Promise<{ release: () => Promise<void> }> };
    };
    let sentinel: { release: () => Promise<void> } | null = null;
    nav.wakeLock
      ?.request("screen")
      .then((wake) => {
        sentinel = wake;
      })
      .catch(() => undefined);
    return () => {
      sentinel?.release().catch(() => undefined);
    };
  }, [inLiveStep]);

  async function runAction(action: () => Promise<MatchScoringState>) {
    setBusy(true);
    setActionError(null);
    try {
      const next = await action();
      // Remind the referee to physically swap courts the moment the switch
      // at 6 happens (the system has already swapped sides). Resuming a
      // game that already switched does not re-show the modal.
      if (scoring !== null && !scoring.sidesSwitched && next.sidesSwitched) {
        setShowSwitchModal(true);
        navigator.vibrate?.(200);
      }
      setScoring(next);
    } catch (caught) {
      setActionError(errorText(caught, "Something went wrong. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  function flipCoin() {
    if (callTeam === null || flipping) return;
    setFlipping(true);
    const result = Math.random() < 0.5 ? "heads" : "tails";
    setTimeout(() => {
      setFlipResult(result);
      setFlipping(false);
    }, 900);
  }

  async function startGame() {
    if (
      callTeam === null ||
      flipResult === null ||
      tossWinner === null ||
      choice === null ||
      sidePick === null ||
      firstServingTeam === null ||
      team1Side === null ||
      firstServer1 === null ||
      firstServer2 === null
    ) {
      return;
    }
    await runAction(() =>
      postMatchSetup(matchId, {
        tossCallTeam: callTeam,
        tossResult: flipResult,
        tossWinnerTeam: tossWinner,
        winnerChoice: choice,
        firstServingTeam,
        team1Side,
        team1FirstServerId: firstServer1,
        team2FirstServerId: firstServer2,
      }),
    );
  }

  async function submitResult() {
    if (!scoring?.complete) return;
    setBusy(true);
    setActionError(null);
    try {
      await submitScore(matchId, {
        team1Score: scoring.scores[0],
        team2Score: scoring.scores[1],
      });
      await onFinished();
    } catch (caught) {
      setActionError(errorText(caught, "Could not submit the result."));
      setBusy(false);
    }
  }

  const leftTeam: Team = scoring?.teamOnLeft ?? 1;
  const rightTeam: Team = otherTeam(leftTeam);

  function renderPanel(team: Team) {
    const players = team === 1 ? team1Players : team2Players;
    const serving =
      scoring !== null &&
      !scoring.complete &&
      scoring.servingTeam === team;
    const score = scoring ? scoring.scores[team - 1] : 0;
    return (
      <button
        type="button"
        disabled={busy || showSwitchModal || scoring === null || scoring.complete}
        onClick={() => void runAction(() => postMatchRally(matchId, team))}
        aria-label={`${teamName(team)} won the rally`}
        className={`flex min-h-40 flex-1 flex-col items-center justify-center gap-1 rounded-3xl px-3 py-4 text-center transition disabled:opacity-60 sm:min-h-56 ${
          serving
            ? "bg-court text-white ring-4 ring-ball"
            : "border-2 border-slate-200 bg-white text-ink"
        }`}
      >
        <span
          className={`max-w-full truncate text-base font-bold sm:text-lg ${serving ? "text-ball" : ""}`}
        >
          {teamName(team)}
        </span>
        <span className="font-display text-6xl font-bold tabular-nums sm:text-8xl">
          {score}
        </span>
        <span className="text-sm">
          {players.map((p) => p.name).join(" + ")}
        </span>
        {serving && scoring ? (
          <span className="mt-1 rounded-full bg-ball px-3 py-1 text-sm font-bold text-court-deep">
            ● SERVING · {playerName(scoring.servingPlayerId ?? -1)}
            {players.length > 1 ? ` · Server ${scoring.serverNumber}` : ""}
          </span>
        ) : scoring?.complete ? (
          scoring.winnerTeam === team ? (
            <span className="mt-1 rounded-full bg-ball px-3 py-1 text-sm font-bold text-court-deep">
              WINNER
            </span>
          ) : null
        ) : (
          <span className="mt-1 text-sm font-medium opacity-60">Receiving</span>
        )}
      </button>
    );
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-paper text-ink">
      <div className="mx-auto flex min-h-full w-full max-w-5xl flex-col px-4 py-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-bold tracking-wide text-slate-500 uppercase">
            {categoryLabel(challenge.category)} · Live scoring
          </p>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold"
          >
            Exit scoring
          </button>
        </div>

        {loadError ? (
          <p role="alert" className="mt-6 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800">
            {loadError}
          </p>
        ) : scoring === null ? (
          <p className="mt-6 text-base text-slate-500">Loading…</p>
        ) : scoring.setup === null ? (
          <div className="mt-4 grid gap-4">
            {actionError ? (
              <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-base text-red-800">
                {actionError}
              </p>
            ) : null}

            {step === "toss" ? (
              <>
                <h2 className="font-display text-2xl font-bold">Coin toss</h2>
                <p className="text-base text-slate-600">
                  Ask both teams — who called Heads?
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {([1, 2] as Team[]).map((team) => (
                    <button
                      key={team}
                      type="button"
                      aria-pressed={callTeam === team}
                      disabled={flipResult !== null}
                      onClick={() => setCallTeam(team)}
                      className={choiceButton(callTeam === team) + " min-h-14"}
                    >
                      {teamName(team)} — Heads
                    </button>
                  ))}
                </div>
                <div className="flex flex-col items-center gap-3 py-2">
                  <div
                    aria-hidden="true"
                    className={`flex h-24 w-24 items-center justify-center rounded-full bg-ball font-display text-3xl font-bold text-court-deep ring-4 ring-court ${
                      flipping ? "animate-spin" : ""
                    }`}
                  >
                    {flipResult === null ? "?" : flipResult === "heads" ? "H" : "T"}
                  </div>
                  {flipResult !== null && tossWinner !== null ? (
                    <p className="text-lg font-bold text-court">
                      {flipResult === "heads" ? "Heads" : "Tails"} —{" "}
                      {teamName(tossWinner)} win the toss!
                    </p>
                  ) : null}
                </div>
                {flipResult === null ? (
                  <button
                    type="button"
                    disabled={callTeam === null || flipping}
                    onClick={flipCoin}
                    className={`${bigButton} bg-court text-white`}
                  >
                    {flipping ? "Flipping…" : "Flip coin"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setStep("choice")}
                    className={`${bigButton} bg-court text-white`}
                  >
                    Continue
                  </button>
                )}
              </>
            ) : null}

            {step === "choice" && tossWinner !== null ? (
              <>
                <h2 className="font-display text-2xl font-bold">
                  {teamName(tossWinner)} won the toss
                </h2>
                <p className="text-base text-slate-600">They choose:</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    aria-pressed={choice === "serve"}
                    onClick={() => setChoice("serve")}
                    className={choiceButton(choice === "serve") + " min-h-14"}
                  >
                    Serve first
                  </button>
                  <button
                    type="button"
                    aria-pressed={choice === "side"}
                    onClick={() => setChoice("side")}
                    className={choiceButton(choice === "side") + " min-h-14"}
                  >
                    Choose side
                  </button>
                </div>
                {choice ? (
                  <button
                    type="button"
                    onClick={() => setStep("side")}
                    className={`${bigButton} bg-court text-white`}
                  >
                    Continue
                  </button>
                ) : null}
              </>
            ) : null}

            {step === "side" && tossWinner !== null && choice !== null ? (
              <>
                <h2 className="font-display text-2xl font-bold">
                  {choice === "serve"
                    ? `${teamName(otherTeam(tossWinner))} choose their side`
                    : `${teamName(tossWinner)} choose their side`}
                </h2>
                <p className="text-base text-slate-600">
                  {choice === "serve"
                    ? `${teamName(tossWinner)} serve first.`
                    : `${teamName(otherTeam(tossWinner))} serve first.`}
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {(["left", "right"] as const).map((side) => (
                    <button
                      key={side}
                      type="button"
                      aria-pressed={sidePick === side}
                      onClick={() => setSidePick(side)}
                      className={choiceButton(sidePick === side) + " min-h-14 capitalize"}
                    >
                      {side} side
                    </button>
                  ))}
                </div>
                {sidePick ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (team1Players.length === 1) setFirstServer1(team1Players[0].id);
                      if (team2Players.length === 1) setFirstServer2(team2Players[0].id);
                      setStep("servers");
                    }}
                    className={`${bigButton} bg-court text-white`}
                  >
                    Continue
                  </button>
                ) : null}
              </>
            ) : null}

            {step === "servers" ? (
              <>
                <h2 className="font-display text-2xl font-bold">First servers</h2>
                <p className="text-base text-slate-600">Who serves first for each team?</p>
                {(
                  [
                    { team: 1 as Team, players: team1Players, value: firstServer1, set: setFirstServer1 },
                    { team: 2 as Team, players: team2Players, value: firstServer2, set: setFirstServer2 },
                  ]
                ).map((row) => (
                  <div key={row.team} className="grid gap-2">
                    <p className="text-sm font-bold tracking-wide text-slate-500 uppercase">
                      {teamName(row.team)}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {row.players.map((player) => (
                        <button
                          key={player.id}
                          type="button"
                          aria-pressed={row.value === player.id}
                          onClick={() => row.set(player.id)}
                          className={choiceButton(row.value === player.id)}
                        >
                          {player.name}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                {firstServingTeam !== null && team1Side !== null ? (
                  <p className="text-base font-medium text-court">
                    {teamName(firstServingTeam)} serve first ·{" "}
                    {teamName(team1Side === "left" ? 1 : 2)} on the left
                  </p>
                ) : null}
                <button
                  type="button"
                  disabled={
                    busy || firstServer1 === null || firstServer2 === null
                  }
                  onClick={() => void startGame()}
                  className={`${bigButton} bg-ball text-court-deep`}
                >
                  {busy ? "Starting…" : "Start game"}
                </button>
              </>
            ) : null}
          </div>
        ) : (
          <div className="mt-4 flex flex-1 flex-col gap-3">
            {actionError ? (
              <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-base text-red-800">
                {actionError}
              </p>
            ) : null}
            {scoring.sidesSwitched && !scoring.complete ? (
              <p className="text-center text-sm font-bold tracking-wide text-court uppercase">
                Sides switched at 6
              </p>
            ) : null}
            <div className="flex flex-1 items-stretch gap-3">
              {renderPanel(leftTeam)}
              <div className="flex w-24 shrink-0 flex-col items-center justify-center gap-2 sm:w-32">
                <p className="text-center font-display text-2xl font-bold tabular-nums sm:text-3xl">
                  {scoring.announcement.join(" – ")}
                </p>
                <p className="text-center text-xs font-medium text-slate-500">
                  {scoring.servingTeam === null
                    ? "Game over"
                    : `Serving: Team ${scoring.servingTeam}`}
                </p>
                <button
                  type="button"
                  disabled={busy || showSwitchModal || scoring.rallyCount === 0}
                  onClick={() => void runAction(() => postMatchUndo(matchId))}
                  className="min-h-11 w-full rounded-full border border-slate-300 bg-white px-3 text-sm font-semibold disabled:opacity-50"
                >
                  Undo rally
                </button>
              </div>
              {renderPanel(rightTeam)}
            </div>
            {scoring.complete ? (
              <div className="grid gap-2">
                <p className="text-center text-lg font-bold text-court">
                  {teamName(scoring.winnerTeam ?? 1)} win{" "}
                  {scoring.scores[0]}–{scoring.scores[1]}!
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void submitResult()}
                  className={`${bigButton} bg-ball text-court-deep`}
                >
                  {busy ? "Submitting…" : "Submit result"}
                </button>
              </div>
            ) : (
              <p className="text-center text-sm text-slate-500">
                Tap the team that won each rally. Game to 11, win by 2.
              </p>
            )}
          </div>
        )}
      </div>

      {showSwitchModal && scoring?.teamOnLeft ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="switch-modal-title"
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-6 text-center shadow-xl">
            <div
              aria-hidden="true"
              className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-ball font-display text-3xl font-bold text-court-deep"
            >
              ⇄
            </div>
            <h2
              id="switch-modal-title"
              className="font-display mt-4 text-2xl font-bold text-ink"
            >
              Switch sides!
            </h2>
            <p className="mt-2 text-base text-slate-600">
              A team reached 6 points — players swap courts now.
            </p>
            <p className="mt-3 text-base font-bold text-court">
              {teamName(scoring.teamOnLeft)} move left ·{" "}
              {teamName(otherTeam(scoring.teamOnLeft))} move right
            </p>
            <button
              type="button"
              autoFocus
              onClick={() => setShowSwitchModal(false)}
              className="mt-5 min-h-14 w-full rounded-full bg-ball text-base font-bold text-court-deep"
            >
              Teams swapped — continue
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
