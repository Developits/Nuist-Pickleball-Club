import { useEffect, useState, type FormEvent } from "react";
import {
  ApiError,
  addReferee,
  closeTournamentRegistration,
  createTournament,
  deleteTournament,
  generateDraw,
  getSupervisorEntries,
  getTournament,
  listReferees,
  listSupervisorTournaments,
  openTournamentRegistration,
  overrideReferee,
  publishDraw,
  removeReferee,
  removeTournamentEntry,
  updateTournament,
  voidDraw,
  type RosterReferee,
  type SupervisorEntries,
  type TournamentDetail,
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
  "w-full min-h-11 rounded-lg border border-slate-300 px-3 text-base text-ink focus:border-court focus:outline-none";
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
  const [detail, setDetail] = useState<TournamentDetail | null>(null);
  const [roster, setRoster] = useState<RosterReferee[]>([]);
  const [newRefereeId, setNewRefereeId] = useState("");
  const [drawSeedInput, setDrawSeedInput] = useState("");
  const [voidReason, setVoidReason] = useState("");
  const [overrideByFixture, setOverrideByFixture] = useState<
    Record<number, string>
  >({});
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editStartsOn, setEditStartsOn] = useState("");
  const [editEndsOn, setEditEndsOn] = useState("");
  const [editVenue, setEditVenue] = useState("");
  const [editAnnouncement, setEditAnnouncement] = useState("");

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

  async function selectTournament(tournament: TournamentListItem["tournament"]) {
    setEntriesFor(tournament);
    setDetail(null);
    setRoster([]);
    setEntries(null);
    try {
      const [entriesResult, detailResult, rosterResult] = await Promise.all([
        getSupervisorEntries(tournament.id),
        getTournament(tournament.id),
        listReferees(tournament.id),
      ]);
      setEntries(entriesResult);
      setDetail(detailResult);
      setRoster(rosterResult);
      setError(null);
    } catch (caught) {
      setError(errorText(caught, "Could not load tournament details."));
    }
  }

  async function refreshSelected(tournamentId: number) {
    await loadEntries(tournamentId);
    try {
      setDetail(await getTournament(tournamentId));
      setRoster(await listReferees(tournamentId));
    } catch (caught) {
      setError(errorText(caught, "Could not refresh tournament details."));
    }
    await load();
  }

  async function onAddReferee(tournamentId: number) {
    setBusy(true);
    setError(null);
    try {
      setRoster(await addReferee(tournamentId, newRefereeId.trim()));
      setNewRefereeId("");
    } catch (caught) {
      setError(errorText(caught, "Could not add the referee."));
    } finally {
      setBusy(false);
    }
  }

  async function onRemoveReferee(tournamentId: number, studentId: string) {
    setBusy(true);
    setError(null);
    try {
      setRoster(await removeReferee(tournamentId, studentId));
      await refreshSelected(tournamentId);
    } catch (caught) {
      setError(errorText(caught, "Could not remove the referee."));
    } finally {
      setBusy(false);
    }
  }

  async function onGenerateDraw(tournamentId: number) {
    setBusy(true);
    setError(null);
    try {
      const seed = drawSeedInput.trim() === "" ? undefined : Number(drawSeedInput);
      await generateDraw(tournamentId, seed);
      await refreshSelected(tournamentId);
    } catch (caught) {
      setError(errorText(caught, "Could not generate the draw."));
    } finally {
      setBusy(false);
    }
  }

  async function onPublishDraw(tournamentId: number) {
    setBusy(true);
    setError(null);
    try {
      await publishDraw(tournamentId);
      await refreshSelected(tournamentId);
    } catch (caught) {
      setError(errorText(caught, "Could not publish the draw."));
    } finally {
      setBusy(false);
    }
  }

  async function onVoidDraw(tournamentId: number) {
    setBusy(true);
    setError(null);
    try {
      await voidDraw(tournamentId, voidReason.trim());
      setVoidReason("");
      await refreshSelected(tournamentId);
    } catch (caught) {
      setError(errorText(caught, "Could not void the draw."));
    } finally {
      setBusy(false);
    }
  }

  async function onOverride(
    tournamentId: number,
    fixtureId: number,
    studentId: string,
  ) {
    setBusy(true);
    setError(null);
    try {
      await overrideReferee(tournamentId, fixtureId, studentId);
      await refreshSelected(tournamentId);
    } catch (caught) {
      setError(errorText(caught, "Could not reassign the referee."));
    } finally {
      setBusy(false);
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

  function startEdit(t: TournamentListItem["tournament"]) {
    setEditingId(t.id);
    setEditTitle(t.title);
    setEditStartsOn(t.starts_on);
    setEditEndsOn(t.ends_on);
    setEditVenue(t.venue);
    setEditAnnouncement(t.announcement);
    setError(null);
  }

  async function saveEdit(id: number) {
    setBusy(true);
    setError(null);
    try {
      await updateTournament(id, {
        title: editTitle.trim(),
        startsOn: editStartsOn,
        endsOn: editEndsOn,
        announcement: editAnnouncement,
        venue: editVenue.trim(),
      });
      setEditingId(null);
      await load();
    } catch (caught) {
      setError(errorText(caught, "Could not save the tournament."));
    } finally {
      setBusy(false);
    }
  }

  async function removeTournament(id: number, title: string) {
    if (!window.confirm(`Delete draft tournament “${title}”? This cannot be undone.`)) return;
    setBusy(true);
    setError(null);
    try {
      await deleteTournament(id);
      await load();
    } catch (caught) {
      setError(errorText(caught, "Could not delete the tournament."));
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
      <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
        Supervisor — Tournaments
      </h1>

      {error ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800">
          {error}
        </p>
      ) : null}

      <section className="mt-6 rounded-2xl border border-slate-200 p-5">
        <h2 className="text-xl font-semibold text-ink">Create tournament</h2>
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
            className="min-h-12 rounded-full bg-court px-6 text-base font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Creating…" : "Create tournament (draft)"}
          </button>
        </form>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold text-ink">Tournaments</h2>
        {loading ? (
          <p className="mt-3 text-base text-slate-500">Loading…</p>
        ) : tournaments.length === 0 ? (
          <p className="mt-3 text-base text-slate-600">
            None yet.
          </p>
        ) : (
          <div className="mt-3 grid gap-3">
            {tournaments.map((item) => (
              <div
                key={item.tournament.id}
                className="rounded-2xl border border-slate-200 p-4"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-lg font-semibold text-ink">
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
                {editingId === item.tournament.id ? (
                  <form
                    className="mt-3 grid gap-3 rounded-xl bg-slate-50 p-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void saveEdit(item.tournament.id);
                    }}
                  >
                    <label className={labelClass}>
                      Title
                      <input className={inputClass} value={editTitle} onChange={(e) => setEditTitle(e.target.value)} required maxLength={200} />
                    </label>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className={labelClass}>
                        Starts on
                        <input type="date" className={inputClass} value={editStartsOn} onChange={(e) => setEditStartsOn(e.target.value)} required />
                      </label>
                      <label className={labelClass}>
                        Ends on
                        <input type="date" className={inputClass} value={editEndsOn} onChange={(e) => setEditEndsOn(e.target.value)} required />
                      </label>
                    </div>
                    <label className={labelClass}>
                      Venue
                      <input className={inputClass} value={editVenue} onChange={(e) => setEditVenue(e.target.value)} maxLength={200} />
                    </label>
                    <label className={labelClass}>
                      Announcement
                      <textarea className={inputClass + " min-h-24 py-2"} value={editAnnouncement} onChange={(e) => setEditAnnouncement(e.target.value)} maxLength={5000} />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button type="submit" disabled={busy} className="min-h-11 rounded-full bg-court px-4 text-sm font-semibold text-white disabled:opacity-50">
                        Save changes
                      </button>
                      <button type="button" onClick={() => setEditingId(null)} className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold">
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  {["draft", "registration_open", "closed"].includes(item.tournament.status) ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => startEdit(item.tournament)}
                      className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold disabled:opacity-50"
                    >
                      Edit
                    </button>
                  ) : null}
                  {item.tournament.status === "draft" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void removeTournament(item.tournament.id, item.tournament.title)}
                      className="min-h-11 rounded-full bg-red-700 px-4 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      Delete draft
                    </button>
                  ) : null}
                  {item.tournament.status === "draft" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onTransition(item.tournament.id, "open")}
                      className="min-h-11 rounded-full bg-court px-4 text-sm font-semibold text-white disabled:opacity-50"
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
                    onClick={() => void selectTournament(item.tournament)}
                    className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold"
                  >
                    Registrations, roster & draw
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
                      <div key={cat.category} className="rounded-xl bg-white p-3">
                        <p className="text-base font-semibold text-ink">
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

                    <div className="rounded-xl bg-white p-3">
                      <p className="text-base font-semibold text-ink">
                        Referee roster
                      </p>
                      {roster.length === 0 ? (
                        <p className="mt-1 text-sm text-slate-500">
                          None yet.
                        </p>
                      ) : (
                        roster.map((ref) => (
                          <div
                            key={ref.id}
                            className="mt-2 flex items-center justify-between gap-2 text-sm text-slate-700"
                          >
                            <span>
                              {ref.name} ({ref.student_id})
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void onRemoveReferee(item.tournament.id, ref.student_id)
                              }
                              className="min-h-11 rounded-full border border-slate-300 px-3 text-sm font-semibold disabled:opacity-50"
                            >
                              Remove
                            </button>
                          </div>
                        ))
                      )}
                      <div className="mt-3 flex gap-2">
                        <input
                          aria-label="New referee student ID"
                          className={inputClass}
                          inputMode="numeric"
                          placeholder="Referee student ID"
                          value={newRefereeId}
                          onChange={(e) => setNewRefereeId(e.target.value)}
                        />
                        <button
                          type="button"
                          disabled={busy || newRefereeId.trim() === ""}
                          onClick={() => void onAddReferee(item.tournament.id)}
                          className="min-h-11 shrink-0 rounded-full bg-court px-4 text-sm font-semibold text-white disabled:opacity-50"
                        >
                          Add
                        </button>
                      </div>
                    </div>

                    <div className="rounded-xl bg-white p-3">
                      <p className="text-base font-semibold text-ink">
                        Draw & schedule
                      </p>
                      <p className="mt-1 text-sm text-slate-600">
                        Status: {item.tournament.status.replaceAll("_", " ")}
                        {detail?.fixtures.length
                          ? ` · ${detail.fixtures.length} fixtures`
                          : ""}
                      </p>
                      {(item.tournament.status === "closed" ||
                        item.tournament.status === "drawn") && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <input
                            aria-label="Draw seed (optional)"
                            className={inputClass + " max-w-40"}
                            inputMode="numeric"
                            placeholder="Seed (optional)"
                            value={drawSeedInput}
                            onChange={(e) => setDrawSeedInput(e.target.value)}
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void onGenerateDraw(item.tournament.id)}
                            className="min-h-11 rounded-full bg-court px-4 text-sm font-semibold text-white disabled:opacity-50"
                          >
                            {item.tournament.status === "drawn"
                              ? "Regenerate draw"
                              : "Generate draw"}
                          </button>
                        </div>
                      )}
                      {item.tournament.status === "drawn" ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void onPublishDraw(item.tournament.id)}
                          className="mt-3 min-h-11 rounded-full bg-court px-4 text-sm font-semibold text-white disabled:opacity-50"
                        >
                          Publish draw & schedule
                        </button>
                      ) : null}
                      {(item.tournament.status === "drawn" ||
                        item.tournament.status === "published") && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <input
                            aria-label="Void draw reason"
                            className={inputClass + " max-w-xs flex-1"}
                            placeholder="Void reason (required)"
                            value={voidReason}
                            onChange={(e) => setVoidReason(e.target.value)}
                          />
                          <button
                            type="button"
                            disabled={busy || voidReason.trim() === ""}
                            onClick={() => void onVoidDraw(item.tournament.id)}
                            className="min-h-11 rounded-full border border-red-300 px-4 text-sm font-semibold text-red-700 disabled:opacity-50"
                          >
                            Void draw
                          </button>
                        </div>
                      )}

                      {detail && detail.fixtures.length > 0 ? (
                        <div className="mt-4 grid gap-2">
                          {detail.fixtures.map((fixture) => {
                            const teamText = (
                              players: typeof fixture.team1,
                              source: typeof fixture.team1_source,
                            ) =>
                              players.length > 0
                                ? players.map((p) => p.name).join(" + ")
                                : (source?.label ?? "TBD");
                            const refereeName = roster.find(
                              (r) => r.id === fixture.referee_id,
                            )?.name;
                            return (
                              <div
                                key={fixture.id}
                                className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700"
                              >
                                <p className="font-semibold text-ink">
                                  {fixture.round_label} ·{" "}
                                  {CATEGORY_LABELS[fixture.category as Category] ??
                                    fixture.category}
                                  {fixture.is_third_place ? " (3rd place)" : ""}
                                </p>
                                <p className="mt-1">
                                  {teamText(fixture.team1, fixture.team1_source)} vs{" "}
                                  {teamText(fixture.team2, fixture.team2_source)}
                                </p>
                                <p className="mt-1 text-slate-500">
                                  {fixture.court
                                    ? `Court ${fixture.court}`
                                    : "Court TBC"}
                                  {fixture.estimated_start
                                    ? ` · ${new Date(fixture.estimated_start).toLocaleString()}`
                                    : ""}
                                  {` · ${fixture.status}`}
                                  {refereeName
                                    ? ` · Referee ${refereeName}`
                                    : fixture.referee_id
                                      ? ` · Referee #${fixture.referee_id}`
                                      : " · No referee"}
                                </p>
                                {fixture.status === "scheduled" ? (
                                  <div className="mt-2 flex flex-wrap gap-2">
                                    <select
                                      aria-label="Override referee"
                                      className="min-h-11 rounded-lg border border-slate-300 px-2 text-sm"
                                      value={overrideByFixture[fixture.id] ?? ""}
                                      onChange={(e) =>
                                        setOverrideByFixture((prev) => ({
                                          ...prev,
                                          [fixture.id]: e.target.value,
                                        }))
                                      }
                                    >
                                      <option value="">Reassign referee…</option>
                                      {roster.map((ref) => (
                                        <option key={ref.id} value={ref.student_id}>
                                          {ref.name} ({ref.student_id})
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      disabled={
                                        busy ||
                                        !(overrideByFixture[fixture.id] ?? "")
                                      }
                                      onClick={() =>
                                        void onOverride(
                                          item.tournament.id,
                                          fixture.id,
                                          overrideByFixture[fixture.id],
                                        )
                                      }
                                      className="min-h-11 rounded-full border border-slate-300 px-3 text-sm font-semibold disabled:opacity-50"
                                    >
                                      Override
                                    </button>
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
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
