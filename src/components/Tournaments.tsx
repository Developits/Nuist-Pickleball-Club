import { useEffect, useState, type FormEvent } from "react";
import {
  ApiError,
  getTournamentLive,
  listPublicTournaments,
  registerTournamentEntry,
  withdrawEntry,
  withdrawPartner,
  type PublicUser,
  type TournamentDetail,
  type TournamentListItem,
} from "../api.ts";
import {
  CATEGORY_FORMAT,
  CATEGORY_LABELS,
  isCategory,
  type Category,
} from "../lib/category.ts";
import { RefereeScoring } from "./RefereeScoring.tsx";

function errorText(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

function categoryLabel(category: string): string {
  return isCategory(category) ? CATEGORY_LABELS[category as Category] : category;
}

function statusText(status: string): string {
  return status.replaceAll("_", " ");
}

const STATUS_STYLES: Record<string, string> = {
  registration_open: "bg-ball text-court-deep",
  published: "bg-blue-100 text-blue-900",
  live: "bg-ball text-court-deep font-bold",
  completed: "bg-emerald-100 text-emerald-900",
  closed: "bg-amber-100 text-amber-900",
  draft: "bg-slate-100 text-slate-600",
  voided: "bg-red-100 text-red-900",
};

function TournamentCards({
  items,
  onOpen,
}: {
  items: TournamentListItem[];
  onOpen: (id: number) => void;
}) {
  if (items.length === 0) {
    return (
      <p className="mt-2 text-base text-slate-600">
        No tournaments announced yet. When a supervisor publishes one,
        registration details will appear here.
      </p>
    );
  }
  return (
    <div className="mt-3 grid gap-3">
      {items.map((item) => (
        <div
          key={item.tournament.id}
          className="rounded-2xl border border-slate-200 bg-white p-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-lg font-semibold text-ink">
              {item.tournament.title}
            </h3>
            <span
              className={`rounded-full px-3 py-1 text-sm font-semibold capitalize ${STATUS_STYLES[item.tournament.status] ?? "bg-slate-100 text-slate-700"}`}
            >
              {statusText(item.tournament.status)}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {item.tournament.starts_on} to {item.tournament.ends_on}
            {item.tournament.venue ? ` · ${item.tournament.venue}` : ""}
          </p>
          <p className="mt-2 text-base text-slate-600">
            {item.categories
              .filter((c) => c.enabled)
              .map((c) => categoryLabel(c.category))
              .join(" · ")}
          </p>
          <button
            type="button"
            onClick={() => onOpen(item.tournament.id)}
            className="mt-3 min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold"
          >
            View tournament
          </button>
        </div>
      ))}
    </div>
  );
}

export function TournamentsListSection({
  onOpen,
}: {
  onOpen: (id: number) => void;
}) {
  const [items, setItems] = useState<TournamentListItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    listPublicTournaments()
      .then((rows) => {
        if (!cancelled) setItems(rows.slice(0, 5));
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section
      id="tournaments"
      className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5"
    >
      <h2 className="text-xl font-semibold text-ink">Tournaments</h2>
      <TournamentCards items={items} onOpen={onOpen} />
    </section>
  );
}

export function TournamentsView({
  onOpen,
}: {
  onOpen: (id: number) => void;
}) {
  const [items, setItems] = useState<TournamentListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listPublicTournaments()
      .then((rows) => {
        if (!cancelled) {
          setItems(rows);
          setError(null);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(errorText(caught, "Could not load tournaments."));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
        Tournaments
      </h1>
      <p className="mt-2 text-base text-slate-600">
        Supervisor-run single-elimination tournaments. Announce, register,
        draw, schedule, live scores, champion.
      </p>
      {error ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800">
          {error}
        </p>
      ) : null}
      {loading ? (
        <p className="mt-6 text-base text-slate-500">Loading…</p>
      ) : (
        <TournamentCards items={items} onOpen={onOpen} />
      )}
    </div>
  );
}

export function TournamentDetailView({
  tournamentId,
  user,
  onBack,
}: {
  tournamentId: number;
  user: PublicUser | null;
  onBack: () => void;
}) {
  const [detail, setDetail] = useState<TournamentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [registerCategory, setRegisterCategory] = useState<string>("mens_singles");
  const [partnerId, setPartnerId] = useState("");
  const [regError, setRegError] = useState<string | null>(null);
  const [regBusy, setRegBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    try {
      const result = await getTournamentLive(tournamentId);
      setDetail(result);
      setError(null);
      const firstOpen = result.categories.find(
        (c) => c.enabled && c.registration_status === "open",
      );
      if (firstOpen) setRegisterCategory(firstOpen.category);
    } catch (caught) {
      setError(errorText(caught, "Could not load the tournament."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    getTournamentLive(tournamentId)
      .then((result) => {
        if (!cancelled) {
          setDetail(result);
          setError(null);
          const firstOpen = result.categories.find(
            (c) => c.enabled && c.registration_status === "open",
          );
          if (firstOpen) setRegisterCategory(firstOpen.category);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(errorText(caught, "Could not load the tournament."));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tournamentId]);

  const tournamentStatus = detail?.tournament.status;
  useEffect(() => {
    if (tournamentStatus !== "published" && tournamentStatus !== "live") {
      return;
    }
    const poll = setInterval(() => {
      void load();
    }, 5000);
    let source: EventSource | null = null;
    if (typeof EventSource !== "undefined") {
      source = new EventSource(`/api/tournaments/${tournamentId}/live-events`);
      source.onmessage = (event) => {
        try {
          setDetail(JSON.parse(event.data) as TournamentDetail);
        } catch {
          // Ignore malformed frames; polling remains the fallback.
        }
      };
      source.onerror = () => {
        // Polling fallback above keeps the scoreboard fresh.
      };
    }
    return () => {
      clearInterval(poll);
      source?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tournamentStatus, tournamentId]);

  async function onRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRegError(null);
    setNotice(null);
    setRegBusy(true);
    try {
      const isDoubles =
        isCategory(registerCategory) &&
        CATEGORY_FORMAT[registerCategory] === "doubles";
      await registerTournamentEntry(tournamentId, {
        category: registerCategory,
        ...(isDoubles ? { partnerStudentId: partnerId.trim() } : {}),
      });
      setNotice(
        isDoubles
          ? "Registered! Your partner has been notified (their acceptance is not required)."
          : "Registered!",
      );
      setPartnerId("");
      await load();
    } catch (caught) {
      setRegError(errorText(caught, "Could not register. Please try again."));
    } finally {
      setRegBusy(false);
    }
  }

  async function onWithdraw(entryId: number, asPartner: boolean) {
    setRegError(null);
    try {
      if (asPartner) {
        await withdrawPartner(tournamentId, entryId);
      } else {
        await withdrawEntry(tournamentId, entryId);
      }
      setNotice("Entry withdrawn.");
      await load();
    } catch (caught) {
      setRegError(errorText(caught, "Could not withdraw."));
    }
  }

  const openCategories =
    detail?.categories.filter(
      (c) => c.enabled && c.registration_status === "open",
    ) ?? [];
  const registerIsDoubles =
    isCategory(registerCategory) &&
    CATEGORY_FORMAT[registerCategory] === "doubles";
  const withdrawable =
    detail !== null &&
    (detail.tournament.status === "draft" ||
      detail.tournament.status === "registration_open" ||
      detail.tournament.status === "closed");

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <button
        type="button"
        onClick={onBack}
        className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold"
      >
        ← Tournaments
      </button>

      {error ? (
        <p role="alert" className="mt-6 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800">
          {error}
        </p>
      ) : null}
      {loading ? (
        <p className="mt-6 text-base text-slate-500">Loading…</p>
      ) : detail ? (
        <>
          <h1 className="mt-6 font-display text-3xl font-bold tracking-tight text-ink">
            {detail.tournament.title}
          </h1>
          <p className="mt-1 text-base text-slate-600">
            {detail.tournament.starts_on} to {detail.tournament.ends_on}
            {detail.tournament.venue ? ` · ${detail.tournament.venue}` : ""} ·
            Status: {statusText(detail.tournament.status)}
          </p>
          {detail.tournament.announcement ? (
            <p className="mt-4 whitespace-pre-line rounded-2xl bg-white p-4 text-base text-slate-700">
              {detail.tournament.announcement}
            </p>
          ) : null}

          <h2 className="mt-8 text-xl font-semibold text-ink">Categories</h2>
          <div className="mt-3 grid gap-3">
            {detail.categories.map((c) => (
              <div
                key={c.category}
                className="rounded-2xl border border-slate-200 p-4"
              >
                <p className="text-base font-semibold text-ink">
                  {categoryLabel(c.category)}
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  {c.enabled
                    ? `${statusText(c.registration_status)} · ${c.entry_count} entries` +
                      (c.entry_cap !== null ? ` / ${c.entry_cap}` : "") +
                      (c.registration_deadline
                        ? ` · Deadline ${new Date(c.registration_deadline).toLocaleString()}`
                        : "")
                    : "Not offered"}
                </p>
              </div>
            ))}
          </div>

          {user && openCategories.length > 0 ? (
            <section className="mt-8 rounded-2xl border border-slate-200 p-5">
              <h2 className="text-xl font-semibold text-ink">Register</h2>
              {notice ? (
                <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-4 py-3 text-base text-emerald-800">
                  {notice}
                </p>
              ) : null}
              {regError ? (
                <p role="alert" className="mt-3 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800">
                  {regError}
                </p>
              ) : null}
              <form onSubmit={onRegister} className="mt-4 grid gap-4" noValidate>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="reg-category" className="text-sm font-medium text-slate-700">
                    Category
                  </label>
                  <select
                    id="reg-category"
                    className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-base"
                    value={registerCategory}
                    onChange={(e) => setRegisterCategory(e.target.value)}
                  >
                    {openCategories.map((c) => (
                      <option key={c.category} value={c.category}>
                        {categoryLabel(c.category)}
                      </option>
                    ))}
                  </select>
                </div>
                {registerIsDoubles ? (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="reg-partner" className="text-sm font-medium text-slate-700">
                      Partner student ID
                    </label>
                    <input
                      id="reg-partner"
                      className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-base"
                      inputMode="numeric"
                      autoComplete="off"
                      value={partnerId}
                      onChange={(e) => setPartnerId(e.target.value)}
                      required
                    />
                    <p className="text-sm text-slate-500">
                      Your partner is notified but does not need to accept.
                    </p>
                  </div>
                ) : null}
                <button
                  type="submit"
                  disabled={regBusy}
                  className="min-h-12 rounded-full bg-court px-6 text-base font-semibold text-white disabled:opacity-50"
                >
                  {regBusy ? "Registering…" : "Register"}
                </button>
              </form>
            </section>
          ) : null}

          {user && detail.myEntries.length > 0 ? (
            <section className="mt-8">
              <h2 className="text-xl font-semibold text-ink">Your entries</h2>
              <div className="mt-3 grid gap-3">
                {detail.myEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 p-4"
                  >
                    <div>
                      <p className="text-base font-semibold text-ink">
                        {categoryLabel(entry.category)}
                      </p>
                      <p className="mt-1 text-sm text-slate-600">
                        {entry.role === "registrant"
                          ? `Partner: ${entry.partner?.name ?? "—"}`
                          : `Registered by: ${entry.registrant.name}`}
                      </p>
                    </div>
                    {withdrawable ? (
                      <button
                        type="button"
                        disabled={regBusy}
                        onClick={() =>
                          void onWithdraw(entry.id, entry.role === "partner")
                        }
                        className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold disabled:opacity-50"
                      >
                        {entry.role === "partner"
                          ? "Withdraw as partner"
                          : "Withdraw entry"}
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {detail.fixtures.length > 0 ? (
            <section className="mt-8">
              <h2 className="text-xl font-semibold text-ink">
                Bracket & fixtures
              </h2>
              <div className="mt-3 grid gap-2">
                {detail.fixtures.map((fixture) => {
                  const teamText = (
                    players: typeof fixture.team1,
                    source: typeof fixture.team1_source,
                  ) =>
                    players.length > 0
                      ? players.map((p) => p.name).join(" + ")
                      : (source?.label ?? "TBD");
                  return (
                    <div
                      key={fixture.id}
                      className="rounded-xl border border-slate-200 px-4 py-3"
                    >
                      <p className="text-base font-semibold text-ink">
                        {fixture.round_label} · {categoryLabel(fixture.category)}
                        {fixture.is_third_place ? " (3rd place)" : ""}
                      </p>
                      <p className="mt-1 text-base text-slate-600">
                        {teamText(fixture.team1, fixture.team1_source)} vs{" "}
                        {teamText(fixture.team2, fixture.team2_source)}
                      </p>
                      <p className="mt-1 text-sm text-slate-500">
                        {fixture.court ? `Court ${fixture.court}` : "Court TBC"}
                        {fixture.estimated_start
                          ? ` · ${new Date(fixture.estimated_start).toLocaleString()}`
                          : ""}
                        {` · ${fixture.status}`}
                        {fixture.winner_team
                          ? ` · Winner: Team ${fixture.winner_team}`
                          : ""}
                      </p>
                      {fixture.games && fixture.games.length > 0 ? (
                        <p className="mt-1 text-base text-slate-700" aria-live="polite">
                          {fixture.games
                            .map(
                              (g) =>
                                `Game ${g.game_no}: ${g.team1_score}–${g.team2_score}`,
                            )
                            .join(" · ")}
                          {fixture.serving
                            ? ` · Serving: Team ${fixture.serving.team}`
                            : ""}
                        </p>
                      ) : null}
                      {user ? (
                        <RefereeScoring
                          fixture={fixture}
                          user={user}
                          onChanged={load}
                        />
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
