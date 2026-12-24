import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ApiError,
  createNotice,
  deleteNotice,
  listNotices,
  pinNotice,
  updateNotice,
  type Notice,
} from "../api.ts";
import {
  filterNotices,
  validateNoticeForm,
  type FieldErrors,
} from "../lib/supervisorUi.ts";
import { ConfirmDeleteDialog } from "./ConfirmDeleteDialog.tsx";

const inputClass =
  "w-full min-w-0 min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-base text-ink placeholder:text-slate-500 focus:border-court";
const labelClass = "block text-sm font-medium text-slate-700";

function errorText(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

export function NoticesManagerView() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pinned, setPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [createErrors, setCreateErrors] = useState<FieldErrors>({});
  const [createError, setCreateError] = useState<string | null>(null);
  const [createFailed, setCreateFailed] = useState(false);
  const createKnownIdsRef = useRef<Set<number> | null>(null);

  const [busyId, setBusyId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editErrors, setEditErrors] = useState<FieldErrors>({});
  const [editError, setEditError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Notice | null>(null);

  const editTriggerRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const restoreEditFocusRef = useRef<number | null>(null);
  const noticesHeadingRef = useRef<HTMLHeadingElement>(null);

  const visibleNotices = filterNotices(notices, search);

  useEffect(() => {
    if (editingId !== null) {
      document.getElementById(`notice-edit-title-${editingId}`)?.focus();
      return;
    }
    const restoreId = restoreEditFocusRef.current;
    if (restoreId === null) return;
    restoreEditFocusRef.current = null;
    editTriggerRefs.current[restoreId]?.focus();
  }, [editingId]);

  async function load() {
    try {
      setNotices(await listNotices());
      setError(null);
    } catch (caught) {
      setError(errorText(caught, "Could not load notices."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    listNotices()
      .then((rows) => {
        if (!cancelled) {
          setNotices(rows);
          setError(null);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(errorText(caught, "Could not load notices."));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function formFieldError(id: string, message?: string) {
    return message ? (
      <p id={`${id}-error`} className="text-sm text-red-700">
        {message}
      </p>
    ) : null;
  }

  async function finishCreateSuccess(message: string) {
    setTitle("");
    setBody("");
    setPinned(false);
    setCreateErrors({});
    setCreateError(null);
    setCreateFailed(false);
    createKnownIdsRef.current = null;
    setSuccessMessage(message);
    await load();
  }

  async function submitCreate() {
    if (saving) return;
    const errors = validateNoticeForm({ title, body });
    setCreateErrors(errors);
    setCreateError(null);
    if (Object.keys(errors).length > 0) {
      const first = Object.keys(errors)[0];
      document
        .getElementById(first === "title" ? "notice-title" : "notice-body")
        ?.focus();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const cleanTitle = title.trim();
      const cleanBody = body.trim();
      if (createFailed) {
        const rows = await listNotices();
        setNotices(rows);
        const knownIds = createKnownIdsRef.current;
        const existing = rows.find(
          (notice) =>
            notice.title === cleanTitle &&
            notice.body === cleanBody &&
            notice.pinned === pinned &&
            !(knownIds?.has(notice.id) ?? false),
        );
        if (existing) {
          await finishCreateSuccess(
            `Published notice “${existing.title}”.`,
          );
          return;
        }
      }
      if (createKnownIdsRef.current === null) {
        createKnownIdsRef.current = new Set(notices.map((notice) => notice.id));
      }
      const created = await createNotice({
        title: cleanTitle,
        body: cleanBody,
        pinned,
      });
      await finishCreateSuccess(`Published notice “${created.title}”.`);
    } catch (caught) {
      setCreateFailed(true);
      setCreateError(errorText(caught, "Could not publish the notice."));
    } finally {
      setSaving(false);
    }
  }

  function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitCreate();
  }

  async function togglePin(notice: Notice) {
    if (busyId !== null) return;
    setBusyId(notice.id);
    setError(null);
    try {
      await pinNotice(notice.id, !notice.pinned);
      setSuccessMessage(
        notice.pinned
          ? `Unpinned notice “${notice.title}”.`
          : `Pinned notice “${notice.title}”.`,
      );
      await load();
    } catch (caught) {
      setError(errorText(caught, "Could not update the notice."));
    } finally {
      setBusyId(null);
    }
  }

  function startEdit(notice: Notice) {
    setEditingId(notice.id);
    setEditTitle(notice.title);
    setEditBody(notice.body);
    setEditErrors({});
    setEditError(null);
    setError(null);
  }

  function cancelEdit(id: number) {
    if (busyId === id) return;
    restoreEditFocusRef.current = id;
    setEditingId(null);
    setEditErrors({});
    setEditError(null);
  }

  async function saveEdit(noticeId: number) {
    if (busyId === noticeId) return;
    const errors = validateNoticeForm({ title: editTitle, body: editBody });
    setEditErrors(errors);
    setEditError(null);
    if (Object.keys(errors).length > 0) {
      const first = Object.keys(errors)[0];
      document
        .getElementById(
          first === "title"
            ? `notice-edit-title-${noticeId}`
            : `notice-edit-body-${noticeId}`,
        )
        ?.focus();
      return;
    }
    setBusyId(noticeId);
    setError(null);
    try {
      const updated = await updateNotice(noticeId, {
        title: editTitle.trim(),
        body: editBody.trim(),
      });
      restoreEditFocusRef.current = noticeId;
      setEditingId(null);
      setEditErrors({});
      setEditError(null);
      setSuccessMessage(`Saved notice “${updated.title}”.`);
      await load();
    } catch (caught) {
      setEditError(errorText(caught, "Could not save the notice."));
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || busyId !== null) return;
    const target = deleteTarget;
    setBusyId(target.id);
    setError(null);
    try {
      await deleteNotice(target.id);
      setDeleteTarget(null);
      setSuccessMessage(`Deleted notice “${target.title}”.`);
      await load();
      requestAnimationFrame(() => noticesHeadingRef.current?.focus());
    } catch (caught) {
      setDeleteTarget(null);
      if (caught instanceof ApiError && caught.status === 404) {
        setSuccessMessage("Notice was already removed.");
        await load();
        requestAnimationFrame(() => noticesHeadingRef.current?.focus());
      } else {
        setError(errorText(caught, "Could not delete the notice."));
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl px-4 pb-10">
      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2
          ref={noticesHeadingRef}
          tabIndex={-1}
          className="min-w-0 font-display text-2xl font-bold break-words text-ink [overflow-wrap:anywhere]"
        >
          Club notices
        </h2>
        <p className="mt-1 text-base text-slate-600">
          On the home page · pinned first.
        </p>

        {error ? (
          <p
            role="alert"
            className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800"
          >
            {error}
          </p>
        ) : null}
        {successMessage ? (
          <p
            role="status"
            aria-live="polite"
            className="mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-base text-emerald-900"
          >
            {successMessage}
          </p>
        ) : null}

        {Object.keys(createErrors).length > 0 ? (
          <p
            role="alert"
            className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800"
          >
            Check the highlighted fields below.
          </p>
        ) : null}
        {createError ? (
          <div
            role="alert"
            className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800"
          >
            <p>{createError}</p>
            {createFailed ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void submitCreate()}
                className="mt-2 min-h-11 rounded-full border border-red-300 bg-white px-4 text-sm font-semibold text-red-800 disabled:opacity-50"
              >
                Retry publish
              </button>
            ) : null}
          </div>
        ) : null}

        <form onSubmit={onCreate} className="mt-4 grid min-w-0 gap-4" noValidate>
          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor="notice-title" className={labelClass}>
              Title
            </label>
            <input
              id="notice-title"
              className={inputClass}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              aria-invalid={createErrors.title ? true : undefined}
              aria-describedby={
                createErrors.title ? "notice-title-error" : undefined
              }
            />
            {formFieldError("notice-title", createErrors.title)}
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor="notice-body" className={labelClass}>
              Body
            </label>
            <textarea
              id="notice-body"
              className={inputClass + " min-h-24 py-2"}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={5000}
              aria-invalid={createErrors.body ? true : undefined}
              aria-describedby={
                createErrors.body ? "notice-body-error" : undefined
              }
            />
            {formFieldError("notice-body", createErrors.body)}
          </div>
          <label className="flex min-h-11 items-center gap-3 text-base text-slate-800">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={pinned}
              onChange={(e) => setPinned(e.target.checked)}
            />
            Pin this notice
          </label>
          <button
            type="submit"
            disabled={saving}
            className="min-h-11 rounded-full bg-court px-5 text-sm font-semibold text-white disabled:opacity-50 sm:justify-self-start"
          >
            {saving ? "Publishing…" : "Publish notice"}
          </button>
        </form>

        <div className="mt-6 flex flex-col gap-1.5">
          <label htmlFor="notice-search" className={labelClass}>
            Search notices
          </label>
          <input
            id="notice-search"
            type="search"
            className={inputClass}
            placeholder="Search title or body"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p role="status" aria-live="polite" className="text-sm text-slate-600">
            Showing {visibleNotices.length} of {notices.length} notices.
          </p>
          {search.trim() !== "" ? (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold text-slate-800"
            >
              Clear search
            </button>
          ) : null}
        </div>

        <div className="mt-4 grid min-w-0 gap-3">
          {loading ? (
            <p className="text-base text-slate-500">Loading…</p>
          ) : notices.length === 0 ? (
            <p className="text-base text-slate-600">None yet.</p>
          ) : visibleNotices.length === 0 ? (
            <p className="text-base text-slate-600">
              No notices match your search.
            </p>
          ) : (
            visibleNotices.map((notice) => (
              <article
                key={notice.id}
                className="min-w-0 rounded-xl border border-slate-200 p-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  {notice.pinned ? (
                    <span className="rounded-full bg-ball px-3 py-1 text-xs font-bold tracking-wide text-court-deep uppercase">
                      Pinned
                    </span>
                  ) : null}
                  <h3 className="min-w-0 text-base font-bold break-words text-ink [overflow-wrap:anywhere]">
                    {notice.title}
                  </h3>
                </div>
                <p className="mt-1 min-w-0 text-sm break-words whitespace-pre-line text-slate-700 [overflow-wrap:anywhere]">
                  {notice.body}
                </p>
                {editingId === notice.id ? (
                  <form
                    className="mt-3 grid min-w-0 gap-2"
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      void saveEdit(notice.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape" && busyId !== notice.id) {
                        e.preventDefault();
                        cancelEdit(notice.id);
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
                          disabled={busyId === notice.id}
                          onClick={() => void saveEdit(notice.id)}
                          className="mt-2 min-h-11 rounded-full border border-red-300 bg-white px-4 text-sm font-semibold text-red-800 disabled:opacity-50"
                        >
                          Retry save
                        </button>
                      </div>
                    ) : null}
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <label
                        htmlFor={`notice-edit-title-${notice.id}`}
                        className={labelClass}
                      >
                        Title
                      </label>
                      <input
                        id={`notice-edit-title-${notice.id}`}
                        className={inputClass}
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        maxLength={200}
                        aria-invalid={editErrors.title ? true : undefined}
                        aria-describedby={
                          editErrors.title
                            ? `notice-edit-title-${notice.id}-error`
                            : undefined
                        }
                      />
                      {formFieldError(
                        `notice-edit-title-${notice.id}`,
                        editErrors.title,
                      )}
                    </div>
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <label
                        htmlFor={`notice-edit-body-${notice.id}`}
                        className={labelClass}
                      >
                        Body
                      </label>
                      <textarea
                        id={`notice-edit-body-${notice.id}`}
                        className={inputClass + " min-h-24 py-2"}
                        value={editBody}
                        onChange={(e) => setEditBody(e.target.value)}
                        maxLength={5000}
                        aria-invalid={editErrors.body ? true : undefined}
                        aria-describedby={
                          editErrors.body
                            ? `notice-edit-body-${notice.id}-error`
                            : undefined
                        }
                      />
                      {formFieldError(
                        `notice-edit-body-${notice.id}`,
                        editErrors.body,
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        disabled={busyId === notice.id}
                        className="min-h-11 rounded-full bg-court px-4 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        disabled={busyId === notice.id}
                        onClick={() => cancelEdit(notice.id)}
                        className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold text-slate-800 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    ref={(node) => {
                      editTriggerRefs.current[notice.id] = node;
                    }}
                    type="button"
                    disabled={busyId === notice.id}
                    onClick={() => startEdit(notice)}
                    className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold text-slate-800 disabled:opacity-50"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={busyId === notice.id}
                    onClick={() => void togglePin(notice)}
                    className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold text-slate-800 disabled:opacity-50"
                  >
                    {notice.pinned ? "Unpin" : "Pin"}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === notice.id}
                    onClick={() => {
                      setError(null);
                      setDeleteTarget(notice);
                    }}
                    className="min-h-11 rounded-full bg-red-700 px-4 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    Delete
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
      </section>

      <ConfirmDeleteDialog
        open={deleteTarget !== null}
        title={
          deleteTarget
            ? `Delete notice “${deleteTarget.title}”?`
            : "Delete notice?"
        }
        description="This removes the notice from the public home page and cannot be undone."
        confirmLabel="Delete notice"
        busy={busyId !== null}
        onCancel={() => {
          if (busyId === null) setDeleteTarget(null);
        }}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
