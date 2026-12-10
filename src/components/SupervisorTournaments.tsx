import { useEffect, useState, type FormEvent } from "react";
import {
  ApiError,
  closeTournamentRegistration,
  createTournament,
  getSupervisorEntries,
  listSupervisorTournaments,
  openTournamentRegistration,
  removeTournamentEntry,
  type SupervisorEntries,
  type TournamentListItem,
} from "../api.ts";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  type Category,
} from "../lib/category.ts";

function errorText(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

const inputClass =
  "w-full min-h-11 rounded-lg border border-slate-300 px-3 text-base text-slate-900 focus:border-slate-900 focus:outline-none";
const labelClass = "block text-sm font-medium text-slate-700";

interface CategoryDraft {
  enabled: boolean;
  cap: string;
  deadline: string;
}

const initialCategoryDrafts = (): Record<Category, CategoryDraft> => ({
  mens_singles: { enabled: true, cap: "", deadline: "" },
  womens_singles: { enabled: false, cap: "", deadline: "" },
  mens_doubles: { enabled: false, cap: "", deadline: "" },
  womens_doubles: { enabled: false, cap: "", deadline: "" },
  mixed_doubles: { enabled: false, cap: "", deadline: "" },
});

export function SupervisorTournamentsView({
  onOpenTournament,
}: {
  onOpenTournament: (id: number) => void;
}) {
  const [tournaments, setTournaments] = useState<TournamentListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState("");
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [venue, setVenue] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [courtsCount, setCourtsCount] = useState("3");
  const [oneGameMinutes, setOneGameMinutes] = useState("20");
  const [bestOfThreeMinutes, setBestOfThreeMinutes] = useState("60");
  const [changeoverMinutes, setChangeoverMinutes] = useState("5");
  const [maxEntries, setMaxEntries] = useState("");
  const [drafts, setDrafts] = useState(initialCategoryDrafts);

  const [entriesFor, setEntriesFor] = useState<TournamentListItem["tournament"] | null>(
    null,
  );
  const [entries, setEntries] = useState<SupervisorEntries | null>(null);

  async function load() {
    try {
      setTournaments(await listSupervisorTournaments());
      setError(null);
    } catch (caught) {
      setError(errorText(caught, "Could not load tournaments."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    listSupervisorTournaments()
      .then((rows) => {
        if (!cancelled) {
          setTournaments(rows);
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

  async function loadEntries(tournamentId: number) {
    try {
      setEntries(await getSupervisorEntries(tournamentId));
    } catch (caught) {
      setError(errorText(caught, "Could not load registrations."));
    }
  }

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await createTournament({
        title: title.trim(),
        startsOn,
        endsOn,
        announcement,
        venue: venue.trim(),
        courtsCount: Number(courtsCount),
        oneGameMinutes: Number(oneGameMinutes),
        bestOfThreeMinutes: Number(bestOfThreeMinutes),
        changeoverMinutes: Number(changeoverMinutes),
        maxEntriesPerStudent:
          maxEntries.trim() === "" ? null : Number(maxEntries),
        categories: CATEGORIES.filter((c) => drafts[c].enabled).map((c) => ({
          category: c,
          entryCap: drafts[c].cap.trim() === "" ? null : Number(drafts[c].cap),
          registrationDeadline:
            drafts[c].deadline.trim() === ""
              ? null
              : new Date(drafts[c].deadline).toISOString(),
        })),
      });
      setTitle("");
      setAnnouncement("");
      await load();
    } catch (caught) {
      setError(errorText(caught, "Could not create the tournament."));
    } finally {
      setBusy(false);
    }
  }

  async function onTransition(id: number, action: "open" | "close") {
    setBusy(true);
    setError(null);
    try {
      if (action === "open") {
        await openTournamentRegistration(id);
      } else {
        await closeTournamentRegistration(id);
      }
      await load();
      if (entriesFor?.id === id) await loadEntries(id);
    } catch (caught) {
      setError(errorText(caught, "Could not update registration."));
    } finally {
      setBusy(false);
    }
  }

  async function onRemoveEntry(tournamentId: number, entryId: number) {
    setBusy(true);
    setError(null);
    try {
      await removeTournamentEntry(tournamentId, entryId);
      await loadEntries(tournamentId);
      await load();
    } catch (caught) {
      setError(errorText(caught, "Could not remove the entry."));
    } finally {
      setBusy(false);
    }
  }

  const field = (
    id: string,
    label: string,
    value: string,
    set: (v: string) => void,
    type = "text",
  ) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        id={id}
        type={type}
        className={inputClass}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight text-slate-900">
        Supervisor — Tournaments
      </h1>

      {error ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800">
          {error}
        </p>
      ) : null}

      <section className="mt-6 rounded-2xl border border-slate-200 p-5">
        <h2 className="text-xl font-semibold text-slate-900">Create tournament</h2>
        <form onSubmit={onCreate} className="mt-4 grid gap-4" noValidate>
          {field("t-title", "Title", title, setTitle)}
          <div className="grid gap-4 sm:grid-cols-2">
            {field("t-starts", "Starts on", startsOn, setStartsOn, "date")}
            {field("t-ends", "Ends on", endsOn, setEndsOn, "date")}
          </div>
          {field("t-venue", "Venue", venue, setVenue)}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="t-announcement" className={labelClass}>
              Announcement
            </label>
            <textarea
              id="t-announcement"
              className={inputClass + " min-h-24 py-2"}
              value={announcement}
              onChange={(e) => setAnnouncement(e.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {field("t-courts", "Courts", courtsCount, setCourtsCount, "number")}
            {field("t-max", "Max entries per student (blank = all)", maxEntries, setMaxEntries, "number")}
            {field("t-one", "One-game minutes", oneGameMinutes, setOneGameMinutes, "number")}
            {field("t-bo3", "Best-of-3 minutes", bestOfThreeMinutes, setBestOfThreeMinutes, "number")}
            {field("t-change", "Changeover minutes", changeoverMinutes, setChangeoverMinutes, "number")}
          </div>

          <div>
            <p className={labelClass}>Categories</p>
            <div className="mt-2 grid gap-3">
              {CATEGORIES.map((category) => (
                <div
                  key={category}
                  className="rounded-xl border border-slate-200 p-3"
                >
                  <label className="flex min-h-11 items-center gap-3 text-base font-medium text-slate-800">
                    <input
                      type="checkbox"
                      className="h-5 w-5"
                      checked={drafts[category].enabled}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [category]: { ...prev[category], enabled: e.target.checked },
                        }))
                      }
                    />
                    {CATEGORY_LABELS[category]}
                  </label>
                  {drafts[category].enabled ? (
                    <div className="mt-2 grid gap-3 sm:grid-cols-2">
                      <div className="flex flex-col gap-1.5">
                        <label htmlFor={`cap-${category}`} className={labelClass}>
                          Entry cap (blank = none)
                        </label>
                        <input
                          id={`cap-${category}`}
                          type="number"
                          className={inputClass}
                          value={drafts[category].cap}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [category]: { ...prev[category], cap: e.target.value },
                            }))
                          }
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label htmlFor={`dl-${category}`} className={labelClass}>
                          Registration deadline
                        </label>
                        <input
                          id={`dl-${category}`}
                          type="datetime-local"
                          className={inputClass}
                          value={drafts[category].deadline}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [category]: { ...prev[category], deadline: e.target.value },
                            }))
                          }
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="min-h-12 rounded-full bg-slate-900 px-6 text-base font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Creating…" : "Create tournament (draft)"}
          </button>
        </form>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold text-slate-900">Tournaments</h2>
        {loading ? (
          <p className="mt-3 text-base text-slate-500">Loading…</p>
        ) : tournaments.length === 0 ? (
          <p className="mt-3 text-base text-slate-600">
            No tournaments yet. Create the first one above.
          </p>
        ) : (
          <div className="mt-3 grid gap-3">
            {tournaments.map((item) => (
              <div
                key={item.tournament.id}
                className="rounded-2xl border border-slate-200 p-4"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-lg font-semibold text-slate-900">
                    {item.tournament.title}
                  </h3>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium capitalize text-slate-700">
                    {item.tournament.status.replaceAll("_", " ")}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-600">
                  {item.tournament.starts_on} to {item.tournament.ends_on} ·{" "}
                  {item.categories.reduce((n, c) => n + c.entry_count, 0)} entries
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {item.tournament.status === "draft" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onTransition(item.tournament.id, "open")}
                      className="min-h-11 rounded-full bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      Open registration
                    </button>
                  ) : null}
                  {item.tournament.status === "registration_open" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onTransition(item.tournament.id, "close")}
                      className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold disabled:opacity-50"
                    >
                      Close registration
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      setEntriesFor(item.tournament);
                      void loadEntries(item.tournament.id);
                    }}
                    className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold"
                  >
                    Registrations
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenTournament(item.tournament.id)}
                    className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold"
                  >
                    Public page
                  </button>
                </div>

                {entriesFor?.id === item.tournament.id && entries ? (
                  <div className="mt-4 grid gap-3">
                    {entries.categories.map((cat) => (
                      <div key={cat.category} className="rounded-xl bg-slate-50 p-3">
                        <p className="text-base font-semibold text-slate-900">
                          {CATEGORY_LABELS[cat.category as Category] ?? cat.category} (
                          {cat.entry_count} entries)
                        </p>
                        {cat.entries.length === 0 ? (
                          <p className="mt-1 text-sm text-slate-500">No entries yet.</p>
                        ) : (
                          cat.entries.map((entry) => (
                            <div
                              key={entry.id}
                              className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-700"
                            >
                              <span>
                                {entry.registrant?.name ?? entry.registrant?.student_id}
                                {entry.partner
                                  ? ` + ${entry.partner.name}`
                                  : ""}
                                {entry.flags.map((flag) => (
                                  <span
                                    key={flag}
                                    className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800"
                                  >
                                    {flag.replaceAll("_", " ")}
                                  </span>
                                ))}
                              </span>
                              {["draft", "registration_open", "closed"].includes(
                                item.tournament.status,
                              ) ? (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void onRemoveEntry(item.tournament.id, entry.id)
                                  }
                                  className="min-h-11 rounded-full border border-slate-300 px-3 text-sm font-semibold disabled:opacity-50"
                                >
                                  Remove
                                </button>
                              ) : null}
                            </div>
                          ))
                        )}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
