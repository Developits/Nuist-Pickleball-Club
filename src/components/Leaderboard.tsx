import { useEffect, useState } from "react";
import {
  ApiError,
  getLeaderboard,
  getRecentResults,
  getSeasons,
  type LeaderboardResponse,
  type LeaderboardRow,
  type RecentResult,
  type SeasonSummary,
} from "../api.ts";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  isCategory,
  type Category,
} from "../lib/category.ts";

function errorText(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

function Row({
  row,
  onSelectPlayer,
}: {
  row: LeaderboardRow;
  onSelectPlayer: (userId: number) => void;
}) {
  const medal =
    row.rank === 1
      ? "border-amber-300 bg-amber-100 text-amber-800"
      : row.rank === 2
        ? "border-slate-300 bg-slate-100 text-slate-700"
        : row.rank === 3
          ? "border-orange-200 bg-orange-50 text-orange-800"
          : "border-transparent text-slate-500";
  return (
    <li className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <span
        className={`flex h-9 w-10 shrink-0 items-center justify-center rounded-full border text-base font-bold tabular-nums ${medal}`}
      >
        {row.rank !== null ? `#${row.rank}` : "—"}
      </span>
      <button
        type="button"
        onClick={() => onSelectPlayer(row.user_id)}
        className="min-h-11 min-w-0 flex-1 text-left"
      >
        <span className="block truncate text-base font-semibold text-ink">
          {row.name}
        </span>
        <span className="block text-sm text-slate-500">
          {row.student_id}
          {row.tier === "provisional" ? " · Provisional" : ""}
        </span>
      </button>
      <span className="shrink-0 text-right">
        <span className="block text-base font-bold text-ink tabular-nums">
          {Math.round(row.rating)}
        </span>
        <span className="block text-sm text-slate-500">
          {row.wins}W–{row.losses}L · {Math.round(row.win_rate * 100)}%
        </span>
      </span>
    </li>
  );
}

export function LeaderboardView({
  onSelectPlayer,
}: {
  onSelectPlayer: (userId: number) => void;
}) {
  const [category, setCategory] = useState<Category>("mens_singles");
  const [seasonId, setSeasonId] = useState<number | null>(null);
  const [seasons, setSeasons] = useState<SeasonSummary[]>([]);
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getSeasons()
      .then((rows) => {
        if (!cancelled) setSeasons(rows);
      })
      .catch(() => {
        if (!cancelled) setSeasons([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    getLeaderboard(category, seasonId ?? undefined)
      .then((result) => {
        if (!cancelled) {
          setData(result);
          setError(null);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setData(null);
          setError(errorText(caught, "Could not load the leaderboard."));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [category, seasonId]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
        Leaderboard
      </h1>
      <p className="mt-2 text-base text-slate-600">
        {data ? `${data.season.label} season` : "Current season"} · ranked
        players need at least 5 matches in the category.
      </p>

      <div className="mt-5 flex max-w-xs flex-col gap-1.5">
        <label htmlFor="leaderboard-season" className="text-sm font-medium text-slate-700">
          Season
        </label>
        <select
          id="leaderboard-season"
          className="min-h-11 rounded-lg border border-slate-300 px-3 text-base"
          value={seasonId === null ? "" : String(seasonId)}
          onChange={(e) => {
            setLoading(true);
            setSeasonId(e.target.value === "" ? null : Number(e.target.value));
          }}
        >
          <option value="">Current season</option>
          {seasons.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
              {s.is_current === 1 ? " (current)" : ""}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-5 flex flex-wrap gap-2" role="tablist" aria-label="Category">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            role="tab"
            aria-selected={category === c}
            onClick={() => {
              setLoading(true);
              setCategory(c);
            }}
            className={
              "min-h-11 rounded-full px-4 text-sm font-semibold " +
              (category === c
                ? "bg-court text-white"
                : "border border-slate-300 text-slate-700")
            }
          >
            {CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>

      {error ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800">
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="mt-6 text-base text-slate-500">Loading…</p>
      ) : data && data.ranked.length === 0 && data.provisional.length === 0 ? (
        <p className="mt-6 text-base text-slate-600">
          No {CATEGORY_LABELS[category]} matches recorded this season yet.
        </p>
      ) : data ? (
        <>
          <h2 className="mt-8 text-xl font-semibold text-ink">
            {CATEGORY_LABELS[category]} — Ranked
          </h2>
          {data.ranked.length === 0 ? (
            <p className="mt-2 text-base text-slate-600">
              No ranked players yet in this category.
            </p>
          ) : (
            <ol className="mt-3 grid gap-2">
              {data.ranked.map((row) => (
                <Row key={row.user_id} row={row} onSelectPlayer={onSelectPlayer} />
              ))}
            </ol>
          )}

          <h2 className="mt-8 text-xl font-semibold text-ink">
            Provisional (fewer than 5 matches)
          </h2>
          {data.provisional.length === 0 ? (
            <p className="mt-2 text-base text-slate-600">
              No provisional players in this category.
            </p>
          ) : (
            <ol className="mt-3 grid gap-2">
              {data.provisional.map((row) => (
                <Row key={row.user_id} row={row} onSelectPlayer={onSelectPlayer} />
              ))}
            </ol>
          )}
        </>
      ) : null}
    </div>
  );
}

export function LeaderboardHighlights({
  onOpen,
  onSelectPlayer,
}: {
  onOpen: () => void;
  onSelectPlayer: (userId: number) => void;
}) {
  const [data, setData] = useState<LeaderboardResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    getLeaderboard("mens_singles")
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch(() => {
        if (!cancelled) setData(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const top = data?.ranked.slice(0, 3) ?? [];

  return (
    <section
      id="leaderboard"
      className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5"
    >
      <h2 className="text-xl font-semibold text-ink">
        Season leaderboard highlights
      </h2>
      {top.length === 0 ? (
        <p className="mt-2 text-base text-slate-600">
          The leaderboard will fill up as soon as the first season matches
          are recorded. Rankings are per category and opponent-strength
          aware.
        </p>
      ) : (
        <ol className="mt-3 grid gap-2">
          {top.map((row) => (
            <Row key={row.user_id} row={row} onSelectPlayer={onSelectPlayer} />
          ))}
        </ol>
      )}
      <button
        type="button"
        onClick={onOpen}
        className="mt-4 min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold text-slate-800"
      >
        View full leaderboard
      </button>
    </section>
  );
}

export function RecentResultsHighlights() {
  const [results, setResults] = useState<RecentResult[]>([]);

  useEffect(() => {
    let cancelled = false;
    getRecentResults(5)
      .then((rows) => {
        if (!cancelled) setResults(rows);
      })
      .catch(() => {
        if (!cancelled) setResults([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const teamNames = (r: RecentResult, team: number) =>
    r.players
      .filter((p) => p.team === team)
      .map((p) => p.name)
      .join(" + ");

  return (
    <section
      id="recent-results"
      className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5"
    >
      <h2 className="text-xl font-semibold text-ink">Recent results</h2>
      {results.length === 0 ? (
        <p className="mt-2 text-base text-slate-600">
          Completed match results will appear here once matches are
          recorded.
        </p>
      ) : (
        <ul className="mt-3 grid gap-2">
          {results.map((r) => (
            <li
              key={r.match_id}
              className="rounded-xl border border-slate-200 bg-white px-4 py-3"
            >
              <p className="text-base font-semibold text-ink">
                {isCategory(r.category) ? CATEGORY_LABELS[r.category] : r.category}
                {r.status === "voided" ? " · Voided" : ""}
              </p>
              <p className="mt-1 text-base text-slate-600">
                {teamNames(r, 1)} vs {teamNames(r, 2)}
                {r.team1_score !== null && r.team2_score !== null
                  ? ` — ${r.team1_score}–${r.team2_score}`
                  : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
