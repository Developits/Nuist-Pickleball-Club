import { useEffect, useState } from "react";
import { ApiError, getAuditLog, type AuditEntry } from "../api.ts";

const ACTIONS = [
  "user.ban",
  "user.unban",
  "user.remove",
  "user.promote",
  "match.void",
  "draw.publish",
  "draw.void",
  "draw.generate",
  "referee.override",
  "fixture.walkover",
  "fixture.double_walkover",
  "tournament.create",
  "tournament.registration_open",
  "tournament.registration_close",
  "tournament.entry_remove",
  "referee_roster.add",
  "referee_roster.remove",
  "season.rollover",
];

export function AuditLogView() {
  const [action, setAction] = useState("");
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getAuditLog(action === "" ? undefined : action)
      .then((rows) => {
        if (!cancelled) {
          setEntries(rows);
          setError(null);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setEntries([]);
          setError(
            caught instanceof ApiError
              ? caught.message
              : "Could not load the audit log.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [action]);

  return (
    <section className="mx-auto w-full min-w-0 max-w-3xl px-4 pb-10">
      <h2 className="min-w-0 text-xl font-semibold break-words text-ink [overflow-wrap:anywhere]">Audit log</h2>
      <div className="mt-3 flex max-w-xs flex-col gap-1.5">
        <label htmlFor="audit-action" className="text-sm font-medium text-slate-700">
          Action
        </label>
        <select
          id="audit-action"
          className="min-h-11 rounded-lg border border-slate-300 px-3 text-base"
          value={action}
          onChange={(e) => {
            setLoading(true);
            setAction(e.target.value);
          }}
        >
          <option value="">All actions</option>
          {ACTIONS.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800">
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="mt-4 text-base text-slate-500">Loading…</p>
      ) : entries.length === 0 ? (
        <p className="mt-4 text-base text-slate-600">None yet.</p>
      ) : (
        <ul className="mt-4 grid min-w-0 gap-2">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="min-w-0 rounded-xl border border-slate-200 px-4 py-3 text-base break-words text-slate-700 [overflow-wrap:anywhere]"
            >
              <strong className="text-ink">{entry.action}</strong> by{" "}
              {entry.actor_student_id} → {entry.target_student_id}
              {entry.reason ? ` · ${entry.reason}` : ""}
              <span className="block text-sm text-slate-500">
                {new Date(entry.created_at).toLocaleString()}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
