import { useEffect, useRef, useState, type FormEvent } from "react";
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
import {
  filterTournaments,
  validateTournamentEditForm,
  validateTournamentForm,
  type FieldErrors,
  type TournamentFormValues,
} from "../lib/supervisorUi.ts";
import { ConfirmDeleteDialog } from "./ConfirmDeleteDialog.tsx";

function errorText(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

const inputClass =
  "w-full min-w-0 min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-base text-ink focus:border-court";
const labelClass = "block text-sm font-medium text-slate-700";

const STATUS_OPTIONS = [
  ["all", "All statuses"],
  ["draft", "Draft"],
  ["registration_open", "Registration open"],
  ["closed", "Registration closed"],
  ["drawn", "Draw generated"],
  ["published", "Published"],
  ["live", "Live"],
  ["completed", "Completed"],
  ["cancelled", "Cancelled"],
] as const;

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
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [createErrors, setCreateErrors] = useState<FieldErrors>({});
  const [createError, setCreateError] = useState<string | null>(null);
  const [createFailed, setCreateFailed] = useState(false);
  const createKnownIdsRef = useRef<Set<number> | null>(null);
  const [editErrors, setEditErrors] = useState<FieldErrors>({});
  const [editError, setEditError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<
    TournamentListItem["tournament"] | null
  >(null);
  const editTriggerRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const restoreEditFocusRef = useRef<number | null>(null);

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

  useEffect(() => {
    if (editingId !== null) {
      document.getElementById(`edit-title-${editingId}`)?.focus();
      return;
    }
    const restoreId = restoreEditFocusRef.current;
    if (restoreId === null) return;
    restoreEditFocusRef.current = null;
    editTriggerRefs.current[restoreId]?.focus();
  }, [editingId]);

  const visibleTournaments = filterTournaments(
    tournaments,
    search,
    statusFilter,
  );
  const filtersActive = search.trim() !== "" || statusFilter !== "all";

  function tournamentFormValues(): TournamentFormValues {
    return {
      title,
      startsOn,
      endsOn,
      venue,
      announcement,
      courtsCount,
      maxEntries,
      oneGameMinutes,
      bestOfThreeMinutes,
      changeoverMinutes,
      categories: CATEGORIES.map((category) => ({
        category,
        enabled: drafts[category].enabled,
        entryCap: drafts[category].cap,
        deadline: drafts[category].deadline,
      })),
    };
  }

  function createFieldId(key: string): string {
    if (key.startsWith("cap:")) return `cap-${key.slice(4)}`;
    if (key.startsWith("deadline:")) return `dl-${key.slice(9)}`;
    switch (key) {
      case "title":
        return "t-title";
      case "startsOn":
        return "t-starts";
      case "endsOn":
        return "t-ends";
      case "venue":
        return "t-venue";
      case "announcement":
        return "t-announcement";
      case "courtsCount":
        return "t-courts";
      case "maxEntries":
        return "t-max";
      case "oneGameMinutes":
        return "t-one";
      case "bestOfThreeMinutes":
        return "t-bo3";
      case "changeoverMinutes":
        return "t-change";
      case "categories":
        return "category-mens_singles";
      default:
        return "";
    }
  }

  function editFieldId(id: number, key: string): string {
    switch (key) {
      case "title":
        return `edit-title-${id}`;
      case "startsOn":
        return `edit-starts-${id}`;
      case "endsOn":
        return `edit-ends-${id}`;
      case "venue":
        return `edit-venue-${id}`;
      case "announcement":
        return `edit-announcement-${id}`;
      default:
        return "";
    }
  }

  function focusFirstError(
    errors: FieldErrors,
    idFor: (key: string) => string,
  ) {
    const firstKey = Object.keys(errors)[0];
    if (!firstKey) return;
    const id = idFor(firstKey);
    if (id) document.getElementById(id)?.focus();
  }

  function fieldError(id: string, message?: string) {
    return message ? (
      <p id={`${id}-error`} className="text-sm text-red-700">
        {message}
      </p>
    ) : null;
  }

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

  async function finishCreateSuccess(message: string) {
    setTitle("");
    setAnnouncement("");
    setCreateErrors({});
    setCreateError(null);
    setCreateFailed(false);
    createKnownIdsRef.current = null;
    setSuccessMessage(message);
    await load();
  }

  async function submitCreate() {
    if (busy) return;
    const errors = validateTournamentForm(tournamentFormValues());
    setCreateErrors(errors);
    setCreateError(null);
    if (Object.keys(errors).length > 0) {
      focusFirstError(errors, createFieldId);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const cleanTitle = title.trim();
      if (createFailed) {
        const rows = await listSupervisorTournaments();
        setTournaments(rows);
        const knownIds = createKnownIdsRef.current;
        const existing = rows.find(
          (item) =>
            item.tournament.title === cleanTitle &&
            item.tournament.starts_on === startsOn &&
            item.tournament.ends_on === endsOn &&
            item.tournament.venue === venue.trim() &&
            !(knownIds?.has(item.tournament.id) ?? false),
        );
        if (existing) {
          await finishCreateSuccess(
            `Draft “${existing.tournament.title}” saved.`,
          );
          return;
        }
      }
      if (createKnownIdsRef.current === null) {
        createKnownIdsRef.current = new Set(
          tournaments.map((item) => item.tournament.id),
        );
      }
      const created = await createTournament({
        title: cleanTitle,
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
        categories: CATEGORIES.filter((category) => drafts[category].enabled).map(
          (category) => ({
            category,
            entryCap:
              drafts[category].cap.trim() === ""
                ? null
                : Number(drafts[category].cap),
            registrationDeadline:
              drafts[category].deadline.trim() === ""
                ? null
                : new Date(drafts[category].deadline).toISOString(),
          }),
        ),
      });
      await finishCreateSuccess(`Draft “${created.tournament.title}” saved.`);
    } catch (caught) {
      setCreateFailed(true);
      setCreateError(errorText(caught, "Could not create the tournament."));
    } finally {
      setBusy(false);
    }
  }

  function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitCreate();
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
    setEditErrors({});
    setEditError(null);
    setError(null);
  }

  function cancelEdit(id: number) {
    if (busy) return;
    restoreEditFocusRef.current = id;
    setEditingId(null);
    setEditErrors({});
    setEditError(null);
  }

  async function saveEdit(id: number) {
    if (busy) return;
    const errors = validateTournamentEditForm({
      title: editTitle,
      startsOn: editStartsOn,
      endsOn: editEndsOn,
      venue: editVenue,
      announcement: editAnnouncement,
    });
    setEditErrors(errors);
    setEditError(null);
    if (Object.keys(errors).length > 0) {
      focusFirstError(errors, (key) => editFieldId(id, key));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await updateTournament(id, {
        title: editTitle.trim(),
        startsOn: editStartsOn,
        endsOn: editEndsOn,
        announcement: editAnnouncement,
        venue: editVenue.trim(),
      });
      restoreEditFocusRef.current = id;
      setEditingId(null);
      setEditErrors({});
      setEditError(null);
      setSuccessMessage(`Saved “${saved.tournament.title}”.`);
      await load();
    } catch (caught) {
      const message = errorText(caught, "Could not save the tournament.");
      if (caught instanceof ApiError && caught.status === 409) {
        setEditingId(null);
        setEditErrors({});
        setEditError(null);
        await load();
        setError(
          `${message} The list was reloaded; check the new status before editing again.`,
        );
      } else {
        setEditError(message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || busy) return;
    const target = deleteTarget;
    setBusy(true);
    setError(null);
    try {
      await deleteTournament(target.id);
      setDeleteTarget(null);
      setSuccessMessage(`Deleted draft “${target.title}”.`);
      await load();
    } catch (caught) {
      const message = errorText(caught, "Could not delete the tournament.");
      setDeleteTarget(null);
      if (caught instanceof ApiError && caught.status === 409) {
        await load();
        setError(`${message} The list was reloaded.`);
      } else {
        setError(message);
      }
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
    error?: string,
  ) => (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        id={id}
        type={type}
        className={inputClass}
        value={value}
        onChange={(e) => set(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      {fieldError(id, error)}
    </div>
  );

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl px-4 py-10">
      <h1 className="min-w-0 font-display text-3xl font-bold break-words tracking-tight text-ink [overflow-wrap:anywhere]">
        Supervisor — Tournaments
      </h1>

      {error ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800">
          {error}
        </p>
      ) : null}
      {successMessage ? (
        <p role="status" aria-live="polite" className="mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-base text-emerald-900">
          {successMessage}
        </p>
      ) : null}

      <section className="mt-6 min-w-0 rounded-2xl border border-slate-200 p-5">
        <h2 className="text-xl font-semibold text-ink">Create tournament</h2>
        {Object.keys(createErrors).length > 0 ? (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800">
            Check the highlighted fields below.
          </p>
        ) : null}
        {createError ? (
          <div role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800">
            <p>{createError}</p>
            {createFailed ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void submitCreate()}
                className="mt-2 min-h-11 rounded-full border border-red-300 bg-white px-4 text-sm font-semibold text-red-800 disabled:opacity-50"
              >
                Retry create
              </button>
            ) : null}
          </div>
        ) : null}
        <form onSubmit={onCreate} className="mt-4 grid min-w-0 gap-4" noValidate>
          {field("t-title", "Title", title, setTitle, "text", createErrors.title)}
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            {field("t-starts", "Starts on", startsOn, setStartsOn, "date", createErrors.startsOn)}
            {field("t-ends", "Ends on", endsOn, setEndsOn, "date", createErrors.endsOn)}
          </div>
          {field("t-venue", "Venue", venue, setVenue, "text", createErrors.venue)}
          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor="t-announcement" className={labelClass}>
              Announcement
            </label>
            <textarea
              id="t-announcement"
              className={inputClass + " min-h-24 py-2"}
              value={announcement}
              onChange={(e) => setAnnouncement(e.target.value)}
              aria-invalid={createErrors.announcement ? true : undefined}
              aria-describedby={
                createErrors.announcement ? "t-announcement-error" : undefined
              }
            />
            {fieldError("t-announcement", createErrors.announcement)}
          </div>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            {field("t-courts", "Courts", courtsCount, setCourtsCount, "number", createErrors.courtsCount)}
            {field("t-max", "Max entries per student (blank = all)", maxEntries, setMaxEntries, "number", createErrors.maxEntries)}
            {field("t-one", "One-game minutes", oneGameMinutes, setOneGameMinutes, "number", createErrors.oneGameMinutes)}
            {field("t-bo3", "Best-of-3 minutes", bestOfThreeMinutes, setBestOfThreeMinutes, "number", createErrors.bestOfThreeMinutes)}
            {field("t-change", "Changeover minutes", changeoverMinutes, setChangeoverMinutes, "number", createErrors.changeoverMinutes)}
          </div>

          <div role="group" aria-labelledby="categories-label" className="min-w-0">
            <p id="categories-label" className={labelClass}>Categories</p>
            <div className="mt-2 grid min-w-0 gap-3">
              {CATEGORIES.map((category) => (
                <div
                  key={category}
                  className="rounded-xl border border-slate-200 p-3"
                >
                  <label className="flex min-h-11 items-center gap-3 text-base font-medium text-slate-800">
                    <input
                      id={`category-${category}`}
                      type="checkbox"
                      className="h-5 w-5"
                      checked={drafts[category].enabled}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [category]: { ...prev[category], enabled: e.target.checked },
                        }))
                      }
                      aria-invalid={createErrors.categories ? true : undefined}
                      aria-describedby={
                        createErrors.categories ? "categories-error" : undefined
                      }
                    />
                    {CATEGORY_LABELS[category]}
                  </label>
                  {drafts[category].enabled ? (
                    <div className="mt-2 grid min-w-0 gap-3 sm:grid-cols-2">
                      <div className="flex min-w-0 flex-col gap-1.5">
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
                          aria-invalid={
                            createErrors[`cap:${category}`] ? true : undefined
                          }
                          aria-describedby={
                            createErrors[`cap:${category}`]
                              ? `cap-${category}-error`
                              : undefined
                          }
                        />
                        {fieldError(
                          `cap-${category}`,
                          createErrors[`cap:${category}`],
                        )}
                      </div>
                      <div className="flex min-w-0 flex-col gap-1.5">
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
                          aria-invalid={
                            createErrors[`deadline:${category}`] ? true : undefined
                          }
                          aria-describedby={
                            createErrors[`deadline:${category}`]
                              ? `dl-${category}-error`
                              : undefined
                          }
                        />
                        {fieldError(
                          `dl-${category}`,
                          createErrors[`deadline:${category}`],
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
            {createErrors.categories ? (
              <p id="categories-error" className="mt-2 text-sm text-red-700">
                {createErrors.categories}
              </p>
            ) : null}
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

      <section className="mt-10 min-w-0">
        <h2 className="text-xl font-semibold text-ink">Tournaments</h2>
        <div className="mt-4 grid min-w-0 gap-3 sm:grid-cols-[1fr_13rem]">
          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor="tournament-search" className={labelClass}>
              Search tournaments
            </label>
            <input
              id="tournament-search"
              type="search"
              className={inputClass}
              placeholder="Search by title or venue"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor="tournament-status" className={labelClass}>
              Status
            </label>
            <select
              id="tournament-status"
              className={inputClass}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              {STATUS_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p role="status" aria-live="polite" className="text-sm text-slate-600">
            Showing {visibleTournaments.length} of {tournaments.length} tournaments.
          </p>
          {filtersActive ? (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setStatusFilter("all");
              }}
              className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold"
            >
              Clear filters
            </button>
          ) : null}
        </div>
        {loading ? (
          <p className="mt-3 text-base text-slate-500">Loading…</p>
        ) : tournaments.length === 0 ? (
          <p className="mt-3 text-base text-slate-600">
            None yet.
          </p>
        ) : visibleTournaments.length === 0 ? (
          <p className="mt-3 text-base text-slate-600">
            No tournaments match these filters.
          </p>
        ) : (
          <div className="mt-3 grid min-w-0 gap-3">
            {visibleTournaments.map((item) => (
              <div
                key={item.tournament.id}
                className="min-w-0 rounded-2xl border border-slate-200 p-4"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="min-w-0 text-lg font-semibold break-words text-ink [overflow-wrap:anywhere]">
                    {item.tournament.title}
                  </h3>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium capitalize text-slate-700">
                    {item.tournament.status.replaceAll("_", " ")}
                  </span>
                </div>
                <p className="mt-1 min-w-0 text-sm break-words text-slate-600 [overflow-wrap:anywhere]">
                  {item.tournament.starts_on} to {item.tournament.ends_on} ·{" "}
                  {item.categories.reduce((n, c) => n + c.entry_count, 0)} entries
                </p>
                {editingId === item.tournament.id ? (
                  <form
                    className="mt-3 grid min-w-0 gap-3 rounded-xl bg-slate-50 p-3"
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      void saveEdit(item.tournament.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape" && !busy) {
                        e.preventDefault();
                        cancelEdit(item.tournament.id);
                      }
                    }}
                  >
                    {Object.keys(editErrors).length > 0 ? (
                      <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
                        Check the highlighted fields below.
                      </p>
                    ) : null}
                    {editError ? (
                      <div role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
                        <p>{editError}</p>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void saveEdit(item.tournament.id)}
                          className="mt-2 min-h-11 rounded-full border border-red-300 bg-white px-4 text-sm font-semibold text-red-800 disabled:opacity-50"
                        >
                          Retry save
                        </button>
                      </div>
                    ) : null}
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <label htmlFor={`edit-title-${item.tournament.id}`} className={labelClass}>
                        Title
                      </label>
                      <input
                        id={`edit-title-${item.tournament.id}`}
                        className={inputClass}
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        maxLength={200}
                        aria-invalid={editErrors.title ? true : undefined}
                        aria-describedby={
                          editErrors.title ? `edit-title-${item.tournament.id}-error` : undefined
                        }
                      />
                      {fieldError(`edit-title-${item.tournament.id}`, editErrors.title)}
                    </div>
                    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                      <div className="flex min-w-0 flex-col gap-1.5">
                        <label htmlFor={`edit-starts-${item.tournament.id}`} className={labelClass}>
                          Starts on
                        </label>
                        <input
                          id={`edit-starts-${item.tournament.id}`}
                          type="date"
                          className={inputClass}
                          value={editStartsOn}
                          onChange={(e) => setEditStartsOn(e.target.value)}
                          aria-invalid={editErrors.startsOn ? true : undefined}
                          aria-describedby={
                            editErrors.startsOn ? `edit-starts-${item.tournament.id}-error` : undefined
                          }
                        />
                        {fieldError(`edit-starts-${item.tournament.id}`, editErrors.startsOn)}
                      </div>
                      <div className="flex min-w-0 flex-col gap-1.5">
                        <label htmlFor={`edit-ends-${item.tournament.id}`} className={labelClass}>
                          Ends on
                        </label>
                        <input
                          id={`edit-ends-${item.tournament.id}`}
                          type="date"
                          className={inputClass}
                          value={editEndsOn}
                          onChange={(e) => setEditEndsOn(e.target.value)}
                          aria-invalid={editErrors.endsOn ? true : undefined}
                          aria-describedby={
                            editErrors.endsOn ? `edit-ends-${item.tournament.id}-error` : undefined
                          }
                        />
                        {fieldError(`edit-ends-${item.tournament.id}`, editErrors.endsOn)}
                      </div>
                    </div>
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <label htmlFor={`edit-venue-${item.tournament.id}`} className={labelClass}>
                        Venue
                      </label>
                      <input
                        id={`edit-venue-${item.tournament.id}`}
                        className={inputClass}
                        value={editVenue}
                        onChange={(e) => setEditVenue(e.target.value)}
                        maxLength={200}
                        aria-invalid={editErrors.venue ? true : undefined}
                        aria-describedby={
                          editErrors.venue ? `edit-venue-${item.tournament.id}-error` : undefined
                        }
                      />
                      {fieldError(`edit-venue-${item.tournament.id}`, editErrors.venue)}
                    </div>
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <label htmlFor={`edit-announcement-${item.tournament.id}`} className={labelClass}>
                        Announcement
                      </label>
                      <textarea
                        id={`edit-announcement-${item.tournament.id}`}
                        className={inputClass + " min-h-24 py-2"}
                        value={editAnnouncement}
                        onChange={(e) => setEditAnnouncement(e.target.value)}
                        maxLength={5000}
                        aria-invalid={editErrors.announcement ? true : undefined}
                        aria-describedby={
                          editErrors.announcement ? `edit-announcement-${item.tournament.id}-error` : undefined
                        }
                      />
                      {fieldError(`edit-announcement-${item.tournament.id}`, editErrors.announcement)}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="submit" disabled={busy} className="min-h-11 rounded-full bg-court px-4 text-sm font-semibold text-white disabled:opacity-50">
                        Save changes
                      </button>
                      <button type="button" disabled={busy} onClick={() => cancelEdit(item.tournament.id)} className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold disabled:opacity-50">
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  {["draft", "registration_open", "closed"].includes(item.tournament.status) ? (
                    <button
                      ref={(node) => {
                        editTriggerRefs.current[item.tournament.id] = node;
                      }}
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
                      onClick={() => {
                        setError(null);
                        setDeleteTarget(item.tournament);
                      }}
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

      <ConfirmDeleteDialog
        open={deleteTarget !== null}
        title={
          deleteTarget
            ? `Delete draft tournament “${deleteTarget.title}”?`
            : "Delete draft tournament?"
        }
        description="This removes the draft and its categories. This cannot be undone."
        confirmLabel="Delete draft"
        busy={busy}
        onCancel={() => {
          if (!busy) setDeleteTarget(null);
        }}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
