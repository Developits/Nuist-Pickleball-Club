import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ApiError,
  acceptChallenge,
  correctScore,
  createChallenge,
  declineChallenge,
  deleteChallenge,
  listChallenges,
  updateChallenge,
  startChallenge,
  getMatchScoring,
  voidMatch,
  type Challenge,
  type PublicUser,
  type MatchScoringState,
  type SearchedPlayer,
} from "../api.ts";
import { EverydayScoring } from "./EverydayScoring.tsx";
import { PlayerIdField } from "./PlayerIdField.tsx";
import {
  CATEGORIES,
  CATEGORY_FORMAT,
  CATEGORY_LABELS,
  isCategory,
  isGenderAllowedInCategory,
  isGender,
  type Category,
} from "../lib/category.ts";

const inputClass =
  "w-full min-h-11 rounded-lg border border-slate-300 px-3 text-base text-ink placeholder:text-slate-500 focus:border-court focus:outline-none";
const labelClass = "block text-sm font-medium text-slate-700";
const actionButtonClass =
  "min-h-11 rounded-full bg-court px-4 text-sm font-semibold text-white disabled:opacity-50";
const secondaryButtonClass =
  "min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold text-slate-800 disabled:opacity-50";


const CATEGORY_HINTS: Record<Category, string> = {
  mens_singles: "1v1 · men",
  womens_singles: "1v1 · women",
  mens_doubles: "2v2 · men",
  womens_doubles: "2v2 · women",
  mixed_doubles: "2v2 · one woman + one man per team",
};

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-amber-100 text-amber-900",
  accepted: "bg-blue-100 text-blue-900",
  started: "bg-ball text-court-deep",
  completed: "bg-emerald-100 text-emerald-900",
  declined: "bg-slate-100 text-slate-600",
  expired: "bg-slate-100 text-slate-600",
  voided: "bg-red-100 text-red-900",
};

const STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  accepted: "Accepted",
  started: "Started",
  completed: "Completed",
  declined: "Declined",
  expired: "Expired",
  voided: "Voided",
};

function errorText(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

function categoryLabel(category: string): string {
  return isCategory(category) ? CATEGORY_LABELS[category] : category;
}

function TextField({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        id={id}
        className={inputClass}
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}


function ChallengeCard({
  challenge,
  user,
  nowMs,
  onChanged,
  autoExpanded = false,
}: {
  challenge: Challenge;
  user: PublicUser;
  nowMs: number;
  onChanged: () => Promise<void>;
  autoExpanded?: boolean;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scoringMatchId, setScoringMatchId] = useState<number | null>(null);
  const [liveState, setLiveState] = useState<MatchScoringState | null>(null);
  const [corr1, setCorr1] = useState("");
  const [corr2, setCorr2] = useState("");
  const [showVoid, setShowVoid] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [expanded, setExpanded] = useState(autoExpanded);
  const [showEdit, setShowEdit] = useState(false);
  const [editTeam1, setEditTeam1] = useState("");
  const [editTeam2, setEditTeam2] = useState("");
  const [editReferee, setEditReferee] = useState("");
  const articleRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (autoExpanded) {
      articleRef.current?.scrollIntoView({ block: "center" });
    }
  }, [autoExpanded]);

  const mePlayer = challenge.players.find((p) => p.id === user.id);
  const matchIdForLive = challenge.match?.id ?? null;
  const isRefForLive = challenge.referee?.id === user.id;
  useEffect(() => {
    if (matchIdForLive === null || isRefForLive) return;
    let cancelled = false;
    const load = () => {
      getMatchScoring(matchIdForLive)
        .then((state) => {
          if (!cancelled) setLiveState(state);
        })
        .catch(() => undefined);
    };
    load();
    const timer = setInterval(load, 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [matchIdForLive, isRefForLive]);
  const isReferee = challenge.referee?.id === user.id;
  const match = challenge.match;
  const canAccept =
    challenge.status === "pending" &&
    ((mePlayer !== undefined && !mePlayer.accepted) ||
      (isReferee && !challenge.referee_accepted));
  const canStart = challenge.status === "accepted" && isReferee;
  const canSubmit = isReferee && match?.status === "started";
  const withinCorrection =
    match?.status === "completed" &&
    match.correction_deadline !== null &&
    new Date(match.correction_deadline).getTime() > nowMs;
  const canCorrect = isReferee && withinCorrection;
  const canVoid = user.role === "supervisor" && match?.status === "completed";
  const isCreator = challenge.created_by === user.id;
  const canEdit =
    isCreator &&
    (challenge.status === "pending" || challenge.status === "accepted");
  const canDelete = isCreator && challenge.status === "pending";

  function startEdit() {
    const ids = (team: number) =>
      challenge.players
        .filter((p) => p.team === team)
        .map((p) => p.student_id)
        .join(", ");
    setEditTeam1(ids(1));
    setEditTeam2(ids(2));
    setEditReferee(challenge.referee?.id === user.id ? "" : (challenge.referee?.student_id ?? ""));
    setShowEdit(true);
    setError(null);
  }

  async function saveEdit() {
    const parse = (raw: string) =>
      raw.split(",").map((s) => s.trim()).filter((s) => s !== "");
    const refereeId = editReferee.trim();
    await updateChallenge(challenge.id, {
      format: isCategory(challenge.category)
        ? CATEGORY_FORMAT[challenge.category]
        : challenge.format === "doubles"
          ? "doubles"
          : "singles",
      team1StudentIds: parse(editTeam1),
      team2StudentIds: parse(editTeam2),
      ...(refereeId === ""
        ? { refereeSelf: true }
        : { refereeStudentId: refereeId }),
    });
    setShowEdit(false);
  }

  async function run(key: string, action: () => Promise<unknown>) {
    setBusy(key);
    setError(null);
    try {
      await action();
      await onChanged();
    } catch (caught) {
      setError(errorText(caught, "Something went wrong. Please try again."));
    } finally {
      setBusy(null);
    }
  }

  function parseScores(a: string, b: string): { team1Score: number; team2Score: number } | null {
    const team1Score = Number(a);
    const team2Score = Number(b);
    if (a.trim() === "" || b.trim() === "" || !Number.isInteger(team1Score) || !Number.isInteger(team2Score)) {
      return null;
    }
    return { team1Score, team2Score };
  }

  const teamLine = (team: number) => (
    <div className="rounded-xl bg-paper p-3">
      <p className="text-sm font-semibold text-slate-500">Team {team}</p>
      {challenge.players
        .filter((p) => p.team === team)
        .map((p) => (
          <p key={p.id} className="text-base text-slate-800">
            {p.name}{" "}
            <span className="text-slate-500">({p.student_id})</span>{" "}
            <span className={p.accepted ? "text-emerald-600" : "text-amber-600"}>
              {p.accepted ? "Accepted" : "Waiting"}
            </span>
          </p>
        ))}
    </div>
  );

  const teamNames = (team: number) =>
    challenge.players
      .filter((pl) => pl.team === team)
      .map((pl) => pl.name)
      .join(" + ");
  const myTeam = mePlayer?.team;
  const titleNames =
    myTeam === 1
      ? `vs ${teamNames(2)}`
      : myTeam === 2
        ? `vs ${teamNames(1)}`
        : `${teamNames(1)} vs ${teamNames(2)}`;
  const shortDate = (iso: string) =>
    new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    });
  let metaLine = "";
  if (challenge.status === "pending") {
    metaLine = `${canAccept ? "Waiting for you" : "Waiting for others"} · expires ${shortDate(challenge.expires_at)}`;
  } else if (challenge.status === "accepted") {
    metaLine = isReferee ? "You're refereeing" : "Ready to start";
  } else if (challenge.status === "started") {
    metaLine = liveState?.setup
      ? `Live ${liveState.scores[0]}–${liveState.scores[1]}`
      : isReferee
        ? "Tap to score"
        : "Live now";
  } else if (challenge.status === "completed" && match?.game) {
    const score = `${match.game.team1_score}–${match.game.team2_score}`;
    metaLine =
      myTeam !== undefined
        ? `${score} · ${match.game.winner_team === myTeam ? "Won" : "Lost"}`
        : score;
  } else if (challenge.status === "declined") {
    metaLine = "Declined";
  } else if (challenge.status === "expired") {
    metaLine = "Expired";
  }

  return (
    <article ref={articleRef} className="bg-white">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        aria-label={`${categoryLabel(challenge.category)} ${titleNames}, ${metaLine}`}
        className="flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left hover:bg-paper"
      >
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${STATUS_STYLES[challenge.status] ?? "bg-slate-100 text-slate-700"}`}
        >
          {STATUS_LABELS[challenge.status] ?? challenge.status}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-ink">
            {categoryLabel(challenge.category)} · {titleNames}
          </span>
          <span className="block truncate text-sm text-slate-500">
            {metaLine}
          </span>
        </span>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`h-5 w-5 shrink-0 text-slate-400 transition-transform ${expanded ? "rotate-180" : ""}`}
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {expanded ? (
        <div className="border-t border-slate-100 px-4 pb-4 pt-3">
          <p className="text-sm text-slate-500">
            Referee {challenge.referee?.name ?? "—"} · expires{" "}
            {shortDate(challenge.expires_at)}
          </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {teamLine(1)}
        {teamLine(2)}
      </div>

      {liveState?.setup ? (
        <p className="mt-3 rounded-lg bg-court-deep px-4 py-2 text-base font-semibold text-white">
          <span className="animate-pulse text-ball">● LIVE</span>{" "}
          {liveState.scores[0]}–{liveState.scores[1]}
          {liveState.servingPlayerId !== null
            ? ` · Serving ${challenge.players.find((pl) => pl.id === liveState.servingPlayerId)?.name ?? ""}`
            : ""}
        </p>
      ) : null}

      {match?.game ? (
        <p className="mt-4 rounded-lg bg-white px-4 py-3 text-base text-slate-800">
          <strong>{match.game.team1_score} – {match.game.team2_score}</strong>{" "}
          (Team {match.game.winner_team} won)
          {match.status === "voided" ? (
            <span className="text-red-700"> · Voided: {match.void_reason}</span>
          ) : null}
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 px-4 py-2 text-base text-red-800">
          {error}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        {canAccept ? (
          <button
            type="button"
            disabled={busy !== null}
            className={actionButtonClass}
            onClick={() => void run("accept", () => acceptChallenge(challenge.id))}
          >
            {busy === "accept" ? "Accepting…" : "Accept"}
          </button>
        ) : null}
        {challenge.status === "pending" ? (
          <button
            type="button"
            disabled={busy !== null}
            className={secondaryButtonClass}
            onClick={() => void run("decline", () => declineChallenge(challenge.id))}
          >
            {busy === "decline" ? "Declining…" : "Decline"}
          </button>
        ) : null}
        {canStart ? (
          <button
            type="button"
            disabled={busy !== null}
            className={actionButtonClass}
            onClick={() =>
              void run("start-open", async () => {
                const updated = await startChallenge(challenge.id);
                if (updated.match_id !== null) {
                  setScoringMatchId(updated.match_id);
                }
                return updated;
              })
            }
          >
            {busy === "start-open" ? "Starting…" : "Start match"}
          </button>
        ) : null}
        {canEdit && !showEdit ? (
          <button
            type="button"
            disabled={busy !== null}
            className={secondaryButtonClass}
            onClick={startEdit}
          >
            Edit
          </button>
        ) : null}
        {canDelete ? (
          <button
            type="button"
            disabled={busy !== null}
            className="min-h-11 rounded-full bg-red-700 px-4 text-sm font-semibold text-white disabled:opacity-50"
            onClick={() => {
              if (window.confirm("Delete this pending challenge? Participants will be notified.")) {
                void run("delete", () => deleteChallenge(challenge.id));
              }
            }}
          >
            {busy === "delete" ? "Deleting…" : "Delete"}
          </button>
        ) : null}
        {canVoid && !showVoid ? (
          <button
            type="button"
            disabled={busy !== null}
            className={secondaryButtonClass}
            onClick={() => setShowVoid(true)}
          >
            Void result…
          </button>
        ) : null}
      </div>

      {showEdit ? (
        <form
          className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run("edit", saveEdit);
          }}
        >
          <p className="text-sm font-semibold text-ink">
            Edit challenge — approvals will reset and everyone must accept again.
          </p>
          <label className={labelClass}>
            Team 1 student IDs (comma-separated)
            <input className={inputClass} value={editTeam1} onChange={(e) => setEditTeam1(e.target.value)} required aria-label="Team 1 student IDs" />
          </label>
          <label className={labelClass}>
            Team 2 student IDs (comma-separated)
            <input className={inputClass} value={editTeam2} onChange={(e) => setEditTeam2(e.target.value)} required aria-label="Team 2 student IDs" />
          </label>
          <label className={labelClass}>
            Referee student ID (leave blank if you referee)
            <input className={inputClass} value={editReferee} onChange={(e) => setEditReferee(e.target.value)} aria-label="Referee student ID" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy !== null} className={actionButtonClass}>
              {busy === "edit" ? "Saving…" : "Save changes"}
            </button>
            <button type="button" disabled={busy !== null} className={secondaryButtonClass} onClick={() => setShowEdit(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {canSubmit && match ? (
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => setScoringMatchId(match.id)}
          className="mt-4 min-h-12 w-full rounded-full bg-ball px-5 text-base font-bold text-court-deep disabled:opacity-50"
        >
          Open live scoring
        </button>
      ) : null}

      {canCorrect && match ? (
        <form
          className="mt-4 grid gap-3 rounded-xl bg-amber-50 p-4 sm:grid-cols-[1fr_1fr_auto]"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            const score = parseScores(corr1, corr2);
            if (!score) {
              setError("Enter both corrected scores as whole numbers.");
              return;
            }
            void run("correct", () => correctScore(match.id, score));
          }}
        >
          <TextField id={`c1-${challenge.id}`} label="Correct Team 1 score" value={corr1} onChange={setCorr1} />
          <TextField id={`c2-${challenge.id}`} label="Correct Team 2 score" value={corr2} onChange={setCorr2} />
          <button type="submit" disabled={busy !== null} className={actionButtonClass + " self-end"}>
            {busy === "correct" ? "Correcting…" : "Correct score"}
          </button>
          <p className="text-sm text-amber-800 sm:col-span-3">
            Correction window open until{" "}
            {match.correction_deadline
              ? new Date(match.correction_deadline).toLocaleString()
              : ""}
            .
          </p>
        </form>
      ) : null}

      {canVoid && showVoid && match ? (
        <form
          className="mt-4 grid gap-3 rounded-xl bg-red-50 p-4 sm:grid-cols-[1fr_auto_auto]"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void run("void", () => voidMatch(match.id, voidReason.trim()));
          }}
        >
          <TextField id={`v-${challenge.id}`} label="Void reason (required)" value={voidReason} onChange={setVoidReason} placeholder="e.g. wrong players entered" />
          <button type="submit" disabled={busy !== null || voidReason.trim() === ""} className="min-h-11 self-end rounded-full bg-red-700 px-4 text-sm font-semibold text-white disabled:opacity-50">
            {busy === "void" ? "Voiding…" : "Confirm void"}
          </button>
          <button type="button" disabled={busy !== null} className={secondaryButtonClass + " self-end"} onClick={() => setShowVoid(false)}>
            Cancel
          </button>
        </form>
      ) : null}
        </div>
      ) : null}

      {scoringMatchId !== null ? (
        <EverydayScoring
          challenge={challenge}
          matchId={scoringMatchId}
          onClose={() => setScoringMatchId(null)}
          onFinished={async () => {
            setScoringMatchId(null);
            await onChanged();
          }}
        />
      ) : null}
    </article>
  );
}

const PAGE_SIZE = 10;

function needsYouChallenge(challenge: Challenge, user: PublicUser): boolean {
  const me = challenge.players.find((pl) => pl.id === user.id);
  const isRef = challenge.referee?.id === user.id;
  if (challenge.status === "pending") {
    return (
      (me !== undefined && !me.accepted) ||
      (isRef && !challenge.referee_accepted)
    );
  }
  if (challenge.status === "accepted" || challenge.status === "started") {
    return isRef;
  }
  return false;
}

export function ChallengesView({
  user,
  focusChallengeId = null,
  onFocusHandled,
}: {
  user: PublicUser;
  focusChallengeId?: number | null;
  onFocusHandled?: () => void;
}) {
  const [initialFocusId] = useState<number | null>(focusChallengeId);
  const [focusMode, setFocusMode] = useState(initialFocusId !== null);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [tab, setTab] = useState<"active" | "completed" | "all">(
    initialFocusId !== null ? "all" : "active",
  );
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [counts, setCounts] = useState({ active: 0, completed: 0 });
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<Category>(
    user.gender === "female" ? "womens_doubles" : "mens_doubles",
  );
  const format = CATEGORY_FORMAT[category];
  const [selfRef, setSelfRef] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [pickedNames, setPickedNames] = useState<Record<string, string>>({});
  const [creating, setCreating] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [stepKey, setStepKey] = useState<
    "role" | "category" | "team1" | "opponents" | "referee" | "review"
  >("role");

  const setField = (key: string) => (value: string) =>
    setFields((prev) => ({ ...prev, [key]: value }));

  const setPickedName = (key: string) => (name: string | null) =>
    setPickedNames((prev) => {
      if (name === null) {
        const next = { ...prev };
        delete next[key];
        return next;
      }
      return { ...prev, [key]: name };
    });

  function applyPage(
    page: Awaited<ReturnType<typeof listChallenges>>,
    append: boolean,
  ) {
    setChallenges((prev) =>
      append ? [...prev, ...page.challenges] : page.challenges,
    );
    setHasMore(page.hasMore);
    setCounts(page.counts);
    setNowMs(Date.now());
    setError(null);
  }

  async function load() {
    try {
      applyPage(
        await listChallenges({
          status: focusMode ? "all" : tab,
          limit: focusMode ? 50 : PAGE_SIZE,
        }),
        false,
      );
    } catch (caught) {
      setError(errorText(caught, "Could not load your challenges."));
    } finally {
      setLoading(false);
    }
  }

  function switchTab(next: "active" | "completed") {
    setFocusMode(false);
    if (next === tab && !focusMode) return;
    setTab(next);
    setChallenges([]);
    setHasMore(false);
    setLoading(true);
    listChallenges({ status: next, limit: PAGE_SIZE })
      .then((page) => applyPage(page, false))
      .catch((caught: unknown) => {
        setError(errorText(caught, "Could not load your challenges."));
      })
      .finally(() => setLoading(false));
  }

  async function loadMore() {
    if (!hasMore || loadingMore || challenges.length === 0) return;
    setLoadingMore(true);
    try {
      applyPage(
        await listChallenges({
          status: tab,
          limit: PAGE_SIZE,
          before: challenges[challenges.length - 1].id,
        }),
        true,
      );
    } catch (caught) {
      setError(errorText(caught, "Could not load more challenges."));
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    listChallenges({
      status: initialFocusId !== null ? "all" : "active",
      limit: initialFocusId !== null ? 50 : PAGE_SIZE,
    })
      .then((page) => {
        if (!cancelled) {
          applyPage(page, false);
          onFocusHandled?.();
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(errorText(caught, "Could not load your challenges."));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // Initial load only; tab switches go through switchTab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const f = (key: string) => (fields[key] ?? "").trim();
    let team1StudentIds: string[];
    let team2StudentIds: string[];
    if (selfRef) {
      team1StudentIds = format === "singles" ? [f("selfA")] : [f("selfA"), f("selfB")];
      team2StudentIds = format === "singles" ? [f("selfB")] : [f("selfC"), f("selfD")];
    } else if (format === "singles") {
      team1StudentIds = [user.student_id];
      team2StudentIds = [f("opp")];
    } else {
      team1StudentIds = [user.student_id, f("partner")];
      team2StudentIds = [f("opp1"), f("opp2")];
    }
    const allIds = [...team1StudentIds, ...team2StudentIds, ...(selfRef ? [] : [f("referee")])];
    if (allIds.some((id) => id === "")) {
      setError("Fill in every student ID.");
      return;
    }
    setCreating(true);
    try {
      await createChallenge({
        format,
        category,
        team1StudentIds,
        team2StudentIds,
        ...(selfRef ? { refereeSelf: true } : { refereeStudentId: f("referee") }),
      });
      setFields({});
      setFormOpen(false);
      setStepKey("role");
      await load();
    } catch (caught) {
      setError(errorText(caught, "Could not create the challenge."));
    } finally {
      setCreating(false);
    }
  }

  const recentPlayers: SearchedPlayer[] = [];
  const seenPlayers = new Set<number>();
  for (const c of challenges) {
    for (const player of c.players) {
      if (player.id !== user.id && !seenPlayers.has(player.id)) {
        seenPlayers.add(player.id);
        recentPlayers.push({
          id: player.id,
          student_id: player.student_id,
          name: player.name,
          gender: player.gender,
        });
      }
    }
  }
  const recentReferees: SearchedPlayer[] = [];
  const seenReferees = new Set<number>();
  for (const c of challenges) {
    if (c.referee && c.referee.id !== user.id && !seenReferees.has(c.referee.id)) {
      seenReferees.add(c.referee.id);
      recentReferees.push({
        id: c.referee.id,
        student_id: c.referee.student_id,
        name: c.referee.name,
        gender: c.referee.gender,
      });
    }
  }

  const playerGender = isGender(user.gender) ? user.gender : null;
  const visibleCategories =
    selfRef || playerGender === null
      ? CATEGORIES
      : CATEGORIES.filter((option) =>
          isGenderAllowedInCategory(playerGender, option),
        );

  function choosePlaying() {
    setSelfRef(false);
    if (
      playerGender !== null &&
      !isGenderAllowedInCategory(playerGender, category)
    ) {
      setCategory(playerGender === "female" ? "womens_doubles" : "mens_doubles");
    }
  }

  type WizardStep =
    | "role"
    | "category"
    | "team1"
    | "opponents"
    | "referee"
    | "review";
  const wizardSteps: WizardStep[] = selfRef
    ? ["role", "category", "team1", "opponents", "review"]
    : format === "doubles"
      ? ["role", "category", "team1", "opponents", "referee", "review"]
      : ["role", "category", "opponents", "referee", "review"];
  const stepIndex = Math.max(0, wizardSteps.indexOf(stepKey));
  const currentStep = wizardSteps[stepIndex];
  const fieldVal = (key: string) => (fields[key] ?? "").trim();
  const filled = (key: string) => /^\d{12}$/.test(fieldVal(key));
  const displayVal = (key: string) => pickedNames[key] ?? fieldVal(key);
  const canContinue =
    currentStep === "role" || currentStep === "category" || currentStep === "review"
      ? true
      : currentStep === "team1"
        ? selfRef
          ? filled("selfA") && (format === "singles" || filled("selfB"))
          : filled("partner")
        : currentStep === "opponents"
          ? selfRef
            ? filled(format === "singles" ? "selfB" : "selfC") &&
              (format === "singles" || filled("selfD"))
            : filled(format === "singles" ? "opp" : "opp1") &&
              (format === "singles" || filled("opp2"))
          : currentStep === "referee"
            ? filled("referee")
            : false;

  function goNext() {
    if (stepIndex < wizardSteps.length - 1) {
      setStepKey(wizardSteps[stepIndex + 1]);
    }
  }

  function goBack() {
    if (stepIndex > 0) {
      setStepKey(wizardSteps[stepIndex - 1]);
    }
  }

  const reviewTeam1 = selfRef
    ? [displayVal("selfA"), ...(format === "doubles" ? [displayVal("selfB")] : [])].filter(Boolean)
    : [user.name, ...(format === "doubles" ? [displayVal("partner")] : [])].filter(Boolean);
  const reviewTeam2 = selfRef
    ? [
        displayVal(format === "singles" ? "selfB" : "selfC"),
        ...(format === "doubles" ? [displayVal("selfD")] : []),
      ].filter(Boolean)
    : [
        displayVal(format === "singles" ? "opp" : "opp1"),
        ...(format === "doubles" ? [displayVal("opp2")] : []),
      ].filter(Boolean);

  const groups =
    tab === "active"
      ? [
          {
            label: "Needs you",
            items: challenges.filter((c) => needsYouChallenge(c, user)),
          },
          {
            label: "Live",
            items: challenges.filter(
              (c) => c.status === "started" && !needsYouChallenge(c, user),
            ),
          },
          {
            label: "Up next",
            items: challenges.filter(
              (c) => c.status === "accepted" && !needsYouChallenge(c, user),
            ),
          },
          {
            label: "Waiting for others",
            items: challenges.filter(
              (c) => c.status === "pending" && !needsYouChallenge(c, user),
            ),
          },
        ].filter((group) => group.items.length > 0)
      : [{ label: "", items: challenges }];

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
          Challenges
        </h1>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setFormOpen(true)}
          className="min-h-11 shrink-0 rounded-full bg-ball px-4 text-sm font-bold text-court-deep"
        >
          + New
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800">
          {error}
        </p>
      ) : null}
      {formOpen ? (
      <div
        className="fixed inset-0 z-50 overflow-y-auto bg-paper"
        role="dialog"
        aria-modal="true"
        aria-label="New challenge"
      >
        <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col px-4 py-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-bold text-ink">
              New challenge
            </h2>
            <button
              type="button"
              autoFocus
              onClick={() => setFormOpen(false)}
              className="min-h-11 shrink-0 rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold"
            >
              Close
            </button>
          </div>
        <form onSubmit={onCreate} className="mt-4 flex flex-1 flex-col gap-4" noValidate>
          <div>
            <p className="text-sm font-medium text-slate-500">
              Step {stepIndex + 1} of {wizardSteps.length}
            </p>
            <div className="mt-2 flex gap-1" aria-hidden="true">
              {wizardSteps.map((stepOption, i) => (
                <span
                  key={stepOption}
                  className={`h-1.5 flex-1 rounded-full ${i <= stepIndex ? "bg-ball" : "bg-slate-200"}`}
                />
              ))}
            </div>
          </div>
          {currentStep === "role" ? (
          <div className="flex flex-col gap-1.5">
            <span className={labelClass} id="challenge-role-label">
              You are
            </span>
            <div
              role="group"
              aria-labelledby="challenge-role-label"
              className="flex gap-2"
            >
              <button
                type="button"
                aria-pressed={!selfRef}
                onClick={choosePlaying}
                className={`min-h-12 flex-1 rounded-full text-sm font-semibold ${
                  !selfRef
                    ? "bg-court text-white"
                    : "border border-slate-300 bg-white text-ink"
                }`}
              >
                Playing
              </button>
              <button
                type="button"
                aria-pressed={selfRef}
                onClick={() => setSelfRef(true)}
                className={`min-h-12 flex-1 rounded-full text-sm font-semibold ${
                  selfRef
                    ? "bg-court text-white"
                    : "border border-slate-300 bg-white text-ink"
                }`}
              >
                Referee
              </button>
            </div>
          </div>
          ) : null}
          {currentStep === "category" ? (
          <div className="flex flex-col gap-1.5">
            <span className={labelClass} id="challenge-category-label">
              Category
            </span>
            <div
              role="group"
              aria-labelledby="challenge-category-label"
              className="flex flex-wrap gap-2"
            >
              {visibleCategories.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={category === option}
                  onClick={() => setCategory(option)}
                  className={`min-h-11 rounded-full px-4 text-sm font-semibold ${
                    category === option
                      ? "bg-court text-white"
                      : "border border-slate-300 bg-white text-ink"
                  }`}
                >
                  {CATEGORY_LABELS[option]}
                </button>
              ))}
            </div>
            <p className="text-sm text-slate-500">{CATEGORY_HINTS[category]}</p>
          </div>
          ) : null}

          {selfRef && currentStep === "team1" ? (
            <>
              <h3 className="text-lg font-bold text-ink">Team 1 players</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <PlayerIdField id="selfA" label="Player 1" value={fields.selfA ?? ""} onChange={setField("selfA")} onSelectedName={setPickedName("selfA")} recent={recentPlayers} nextId="selfB" />
                {format === "doubles" ? (
                  <PlayerIdField id="selfB" label="Player 2" value={fields.selfB ?? ""} onChange={setField("selfB")} onSelectedName={setPickedName("selfB")} recent={recentPlayers} nextId="selfC" />
                ) : null}
              </div>
            </>
          ) : selfRef && currentStep === "opponents" ? (
            <>
              <h3 className="text-lg font-bold text-ink">Team 2 players</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <PlayerIdField id={format === "singles" ? "selfB" : "selfC"} label={format === "singles" ? "Opponent" : "Opponent 1"} value={fields[format === "singles" ? "selfB" : "selfC"] ?? ""} onChange={setField(format === "singles" ? "selfB" : "selfC")} onSelectedName={setPickedName(format === "singles" ? "selfB" : "selfC")} recent={recentPlayers} nextId="selfD" />
                {format === "doubles" ? (
                  <PlayerIdField id="selfD" label="Opponent 2" value={fields.selfD ?? ""} onChange={setField("selfD")} onSelectedName={setPickedName("selfD")} recent={recentPlayers} />
                ) : null}
              </div>
            </>
          ) : !selfRef && currentStep === "team1" ? (
            <>
              <h3 className="text-lg font-bold text-ink">Your partner</h3>
              <PlayerIdField id="partner" label="Partner" value={fields.partner ?? ""} onChange={setField("partner")} onSelectedName={setPickedName("partner")} recent={recentPlayers} nextId="opp1" />
            </>
          ) : !selfRef && currentStep === "opponents" ? (
            <>
              <h3 className="text-lg font-bold text-ink">Opponents</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <PlayerIdField id="opp1" label={format === "singles" ? "Opponent" : "Opponent 1"} value={fields[format === "singles" ? "opp" : "opp1"] ?? ""} onChange={setField(format === "singles" ? "opp" : "opp1")} onSelectedName={setPickedName(format === "singles" ? "opp" : "opp1")} recent={recentPlayers} nextId={format === "singles" ? "referee" : "opp2"} />
                {format === "doubles" ? (
                  <PlayerIdField id="opp2" label="Opponent 2" value={fields.opp2 ?? ""} onChange={setField("opp2")} onSelectedName={setPickedName("opp2")} recent={recentPlayers} nextId="referee" />
                ) : null}
              </div>
            </>
          ) : !selfRef && currentStep === "referee" ? (
            <>
              <h3 className="text-lg font-bold text-ink">Referee</h3>
              <PlayerIdField id="referee" label="Referee" value={fields.referee ?? ""} onChange={setField("referee")} onSelectedName={setPickedName("referee")} recent={recentReferees} />
            </>
          ) : currentStep === "review" ? (
            <>
              <h3 className="text-lg font-bold text-ink">Review &amp; send</h3>
              <div className="rounded-xl bg-paper p-4 text-base text-slate-700">
                <p>
                  <strong className="text-ink">{CATEGORY_LABELS[category]}</strong>
                  {selfRef ? " · you referee" : " · you play"}
                </p>
                <p className="mt-2">
                  Team 1: {reviewTeam1.join(" + ") || "—"}
                </p>
                <p>
                  Team 2: {reviewTeam2.join(" + ") || "—"}
                </p>
                {!selfRef ? <p>Referee: {displayVal("referee") || "—"}</p> : null}
              </div>
            </>
          ) : null}

          <div className="mt-auto flex gap-2 pt-4">
            {stepIndex > 0 ? (
              <button
                type="button"
                onClick={goBack}
                className="min-h-12 rounded-full border border-slate-300 px-5 text-base font-semibold text-ink"
              >
                Back
              </button>
            ) : null}
            {currentStep === "review" ? (
              <button type="submit" disabled={creating} className="min-h-12 flex-1 rounded-full bg-ball px-6 text-base font-bold text-court-deep disabled:opacity-50">
                {creating ? "Sending…" : "Send challenge"}
              </button>
            ) : (
              <button
                type="button"
                disabled={!canContinue}
                onClick={goNext}
                className="min-h-12 flex-1 rounded-full bg-court px-6 text-base font-semibold text-white disabled:opacity-50"
              >
                Continue
              </button>
            )}
          </div>
        </form>
        </div>
      </div>
      ) : null}

      <section className="mt-6">
        <div
          role="group"
          aria-label="Challenge lists"
          className="flex rounded-full bg-slate-100 p-1"
        >
          <button
            type="button"
            aria-pressed={tab === "active"}
            onClick={() => switchTab("active")}
            className={`min-h-11 flex-1 rounded-full px-4 text-sm font-semibold tabular-nums ${
              tab === "active"
                ? "bg-court text-white shadow-sm"
                : "text-slate-600"
            }`}
          >
            Active ({counts.active})
          </button>
          <button
            type="button"
            aria-pressed={tab === "completed"}
            onClick={() => switchTab("completed")}
            className={`min-h-11 flex-1 rounded-full px-4 text-sm font-semibold tabular-nums ${
              tab === "completed"
                ? "bg-court text-white shadow-sm"
                : "text-slate-600"
            }`}
          >
            Completed ({counts.completed})
          </button>
        </div>

        <div className="min-h-[180px]">
        {loading ? (
          <div className="mt-4 grid gap-2" aria-label="Loading challenges">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-[60px] animate-pulse rounded-2xl bg-slate-200/70"
              />
            ))}
          </div>
        ) : challenges.length === 0 ? (
          <div className="flex min-h-[180px] items-center justify-center">
            <p className="text-base text-slate-500">
              {tab === "active"
                ? "No active challenges."
                : "No completed matches yet."}
            </p>
          </div>
        ) : (
          <>
            {groups.map((group) => (
              <div key={group.label || "all"} className="mt-5">
                {group.label ? (
                  <h3 className="text-xs font-bold tracking-widest text-slate-400 uppercase">
                    {group.label}
                  </h3>
                ) : null}
                <div className="mt-2 divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  {group.items.map((challenge) => (
                    <ChallengeCard
                      key={challenge.id}
                      challenge={challenge}
                      user={user}
                      nowMs={nowMs}
                      onChanged={load}
                      autoExpanded={challenge.id === initialFocusId}
                    />
                  ))}
                </div>
              </div>
            ))}
            {hasMore ? (
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void loadMore()}
                className="mt-4 min-h-11 w-full rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-ink disabled:opacity-50"
              >
                {loadingMore ? "Loading…" : "Load more"}
              </button>
            ) : null}
          </>
        )}
        </div>
      </section>
    </div>
  );
}
