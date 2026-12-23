import { useEffect, useState, type FormEvent } from "react";
import {
  ApiError,
  createNotice,
  deleteNotice,
  listNotices,
  pinNotice,
  updateNotice,
  type Notice,
} from "../api.ts";

const inputClass =
  "w-full min-h-11 rounded-lg border border-slate-300 px-3 text-base text-ink placeholder:text-slate-500 focus:border-court focus:outline-none";

function errorText(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

export function NoticesManagerView() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pinned, setPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");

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

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await createNotice({ title: title.trim(), body: body.trim(), pinned });
      setTitle("");
      setBody("");
      setPinned(false);
      await load();
    } catch (caught) {
      setError(errorText(caught, "Could not publish the notice."));
    } finally {
      setSaving(false);
    }
  }

  async function togglePin(notice: Notice) {
    setBusyId(notice.id);
    setError(null);
    try {
      await pinNotice(notice.id, !notice.pinned);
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
    setError(null);
  }

  async function saveEdit(noticeId: number) {
    setBusyId(noticeId);
    setError(null);
    try {
      await updateNotice(noticeId, {
        title: editTitle.trim(),
        body: editBody.trim(),
      });
      setEditingId(null);
      await load();
    } catch (caught) {
      setError(errorText(caught, "Could not save the notice."));
    } finally {
      setBusyId(null);
    }
  }

  async function remove(notice: Notice) {
    setBusyId(notice.id);
    setError(null);
    try {
      await deleteNotice(notice.id);
      await load();
    } catch (caught) {
      setError(errorText(caught, "Could not delete the notice."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-10">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="font-display text-2xl font-bold text-ink">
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

        <form onSubmit={onCreate} className="mt-4 grid gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="notice-title" className="text-sm font-medium text-slate-700">
              Title
            </label>
            <input
              id="notice-title"
              className={inputClass}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              required
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="notice-body" className="text-sm font-medium text-slate-700">
              Body
            </label>
            <textarea
              id="notice-body"
              className={inputClass + " min-h-24 py-2"}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={5000}
              required
            />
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
            disabled={saving || title.trim() === "" || body.trim() === ""}
            className="min-h-11 rounded-full bg-court px-5 text-sm font-semibold text-white disabled:opacity-50 sm:justify-self-start"
          >
            {saving ? "Publishing…" : "Publish notice"}
          </button>
        </form>

        <div className="mt-6 grid gap-3">
          {loading ? (
            <p className="text-base text-slate-500">Loading…</p>
          ) : notices.length === 0 ? (
            <p className="text-base text-slate-600">None yet.</p>
          ) : (
            notices.map((notice) => (
              <article
                key={notice.id}
                className="rounded-xl border border-slate-200 p-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  {notice.pinned ? (
                    <span className="rounded-full bg-ball px-3 py-1 text-xs font-bold tracking-wide text-court-deep uppercase">
                      Pinned
                    </span>
                  ) : null}
                  <h3 className="text-base font-bold text-ink">
                    {notice.title}
                  </h3>
                </div>
                <p className="mt-1 whitespace-pre-line text-sm text-slate-700">
                  {notice.body}
                </p>
                {editingId === notice.id ? (
                  <form
                    className="mt-3 grid gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void saveEdit(notice.id);
                    }}
                  >
                    <label className="flex flex-col gap-1 text-sm font-medium text-slate-700">
                      Title
                      <input
                        className={inputClass}
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        maxLength={200}
                        required
                        aria-label="Edit title"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-sm font-medium text-slate-700">
                      Body
                      <textarea
                        className={inputClass + " min-h-24 py-2"}
                        value={editBody}
                        onChange={(e) => setEditBody(e.target.value)}
                        maxLength={5000}
                        required
                        aria-label="Edit body"
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        disabled={busyId === notice.id || editTitle.trim() === "" || editBody.trim() === ""}
                        className="min-h-11 rounded-full bg-court px-4 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold text-slate-800"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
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
                    onClick={() => void remove(notice)}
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
    </div>
  );
}
