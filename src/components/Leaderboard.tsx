import { useEffect, useState } from "react";
import {
  ApiError,
  getLeaderboard,
  getSeasons,
  type LeaderboardResponse,
  type LeaderboardRow,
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
  own = false,
}: {
  row: LeaderboardRow;
  onSelectPlayer: (userId: number) => void;
  own?: boolean;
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
    <li
      className={`flex items-center gap-3 rounded-xl border px-3 py-1.5 ${
        own ? "border-ball bg-ball/30" : "border-slate-200 bg-white"
      }`}
    >
      <span
        className={`flex h-8 w-9 shrink-0 items-center justify-center rounded-full border text-sm font-bold tabular-nums ${medal}`}
      >
        {row.rank !== null ? `#${row.rank}` : "—"}
      </span>
      <button
        type="button"
        onClick={() => onSelectPlayer(row.user_id)}
        className="min-h-11 min-w-0 flex-1 text-left"
      >
        <span className="block truncate text-[15px] font-semibold text-ink">
          {row.name}
        </span>
      </button>
      <span className="shrink-0 tabular-nums">
        <span className="text-base font-bold text-ink">
          {Math.round(row.rating)}
        </span>{" "}
        <span className="text-sm text-slate-500">
          ({row.wins}W–{row.losses}L · {Math.round(row.win_rate * 100)}%)
        </span>
      </span>
    </li>
  );
}

export function LeaderboardView({
  onSelectPlayer,
  currentUserId,
}: {
  onSelectPlayer: (userId: number) => void;
  currentUserId?: number;
}) {
  const [category, setCategory] = useState<Category>(() => {
    const saved = localStorage.getItem("leaderboard-category");
    return isCategory(saved) ? saved : "mens_singles";
  });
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
      <div className="mt-5 grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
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

        <div className="flex flex-col gap-1.5">
          <label htmlFor="leaderboard-category" className="text-sm font-medium text-slate-700">
            Game type
          </label>
          <select
            id="leaderboard-category"
            className="min-h-11 rounded-lg border border-slate-300 px-3 text-base"
            value={category}
            onChange={(e) => {
              const next = e.target.value as Category;
              setLoading(true);
              setCategory(next);
              localStorage.setItem("leaderboard-category", next);
            }}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800">
          {error}
        </p>
      ) : null}

      {loading ? (
        <div className="mt-4 grid gap-1.5" aria-label="Loading leaderboard">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[52px] animate-pulse rounded-xl bg-slate-200/70" />
          ))}
        </div>
      ) : data && data.ranked.length === 0 ? (
        <p className="mt-4 text-base text-slate-600">None yet.</p>
      ) : data ? (
        <ol className="mt-4 grid gap-1.5">
          {data.ranked.map((row) => (
            <Row
              key={row.user_id}
              row={row}
              onSelectPlayer={onSelectPlayer}
              own={row.user_id === currentUserId}
            />
          ))}
        </ol>
      ) : null}
    </div>
  );
}
