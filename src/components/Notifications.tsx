import { useEffect, useState } from "react";
import {
  ApiError,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItem,
} from "../api.ts";

const TYPE_LABELS: Record<string, string> = {
  challenge_received: "New challenge",
  challenge_accepted: "Challenge accepted",
  challenge_ready: "Challenge ready to start",
  challenge_declined: "Challenge declined",
  challenge_expired: "Challenge expired",
  challenge_started: "Match started",
  match_result: "Match result",
  match_corrected: "Score corrected",
  match_voided: "Result voided",
};

function labelFor(type: string): string {
  return TYPE_LABELS[type] ?? type.replaceAll("_", " ");
}

export function NotificationsView({
  onChanged,
}: {
  onChanged?: () => void;
}) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      setNotifications(await listNotifications());
      setError(null);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Could not load notifications.",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const source = new EventSource("/api/events");
    source.onmessage = () => {
      void load();
    };
    source.onerror = () => {
      // Polling via load() on actions remains the fallback.
    };
    return () => source.close();
  }, []);

  useEffect(() => {
    let cancelled = false;
    listNotifications()
      .then((rows) => {
        if (!cancelled) {
          setNotifications(rows);
          setError(null);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(
            caught instanceof ApiError
              ? caught.message
              : "Could not load notifications.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function markOne(id: number) {
    setBusy(true);
    try {
      await markNotificationRead(id);
      await load();
      onChanged?.();
    } catch {
      setError("Could not mark the notification read.");
    } finally {
      setBusy(false);
    }
  }

  async function markAll() {
    setBusy(true);
    try {
      await markAllNotificationsRead();
      await load();
      onChanged?.();
    } catch {
      setError("Could not mark notifications read.");
    } finally {
      setBusy(false);
    }
  }

  const hasUnread = notifications.some((n) => n.read_at === null);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">
          Notifications
        </h1>
        {hasUnread ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void markAll()}
            className="min-h-11 rounded-full border border-slate-300 px-4 text-sm font-semibold disabled:opacity-50"
          >
            Mark all read
          </button>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800">
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="mt-4 text-base text-slate-500">Loading…</p>
      ) : notifications.length === 0 ? (
        <p className="mt-4 text-base text-slate-600">
          No notifications yet. Challenge invitations and results will
          appear here.
        </p>
      ) : (
        <ul className="mt-4 grid gap-3">
          {notifications.map((notification) => (
            <li
              key={notification.id}
              className={
                "flex items-center justify-between gap-3 rounded-2xl border p-4 " +
                (notification.read_at === null
                  ? "border-slate-300 bg-slate-50"
                  : "border-slate-200 bg-white")
              }
            >
              <div>
                <p className="text-base font-semibold text-slate-900">
                  {labelFor(notification.type)}
                  {notification.read_at === null ? (
                    <span className="ml-2 rounded-full bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white">
                      New
                    </span>
                  ) : null}
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  {new Date(notification.created_at).toLocaleString()}
                  {typeof notification.data.category === "string"
                    ? ` · ${notification.data.category.replaceAll("_", " ")}`
                    : ""}
                </p>
              </div>
              {notification.read_at === null ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void markOne(notification.id)}
                  className="min-h-11 shrink-0 rounded-full border border-slate-300 px-4 text-sm font-semibold disabled:opacity-50"
                >
                  Mark read
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
