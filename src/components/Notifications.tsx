import { useEffect, useRef, useState } from "react";
import {
  ApiError,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItem,
} from "../api.ts";
import { CATEGORY_LABELS, isCategory } from "../lib/category.ts";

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
  tournament_registration: "Registration confirmed",
  tournament_draw_published: "Draw published",
  tournament_draw_voided: "Draw voided",
  tournament_entry_removed: "Entry removed",
  tournament_entry_withdrawn: "Entry withdrawn",
  tournament_partner_withdrawn: "Partner withdrew",
  referee_assignment: "Referee assignment",
};

function labelFor(type: string): string {
  return TYPE_LABELS[type] ?? type.replaceAll("_", " ");
}

export function NotificationsView({
  unreadCount,
  onChanged,
  onOpenChallenge,
  onOpenTournament,
}: {
  /** Live unread count from the app-level SSE stream (App.tsx). */
  unreadCount?: number;
  onChanged?: () => void;
  onOpenChallenge?: (challengeId: number) => void;
  onOpenTournament?: (tournamentId: number) => void;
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

  // Realtime updates arrive via the app-level SSE stream (App.tsx); when
  // its unread count moves while this view is open, reload the list.
  const firstUnreadRef = useRef(true);
  useEffect(() => {
    if (unreadCount === undefined) return;
    if (firstUnreadRef.current) {
      firstUnreadRef.current = false;
      return;
    }
    void load();
  }, [unreadCount]);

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

  async function openNotification(notification: NotificationItem) {
    if (notification.read_at === null) {
      try {
        await markNotificationRead(notification.id);
        onChanged?.();
      } catch {
        // Opening the target matters more than the read flag.
      }
    }
    if (typeof notification.data.challengeId === "number") {
      onOpenChallenge?.(notification.data.challengeId);
    } else if (typeof notification.data.tournamentId === "number") {
      onOpenTournament?.(notification.data.tournamentId);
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
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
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
          None yet.
        </p>
      ) : (
        <ul className="mt-4 grid gap-3">
          {notifications.map((notification) => {
            const hasTarget =
              typeof notification.data.challengeId === "number" ||
              typeof notification.data.tournamentId === "number";
            const content = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-semibold text-ink">
                    {labelFor(notification.type)}
                    {notification.read_at === null ? (
                      <span className="ml-2 rounded-full bg-court px-2 py-0.5 text-xs font-semibold text-white">
                        New
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-1 block text-sm text-slate-500">
                    {new Date(notification.created_at).toLocaleString()}
                    {typeof notification.data.category === "string"
                      ? ` · ${isCategory(notification.data.category) ? CATEGORY_LABELS[notification.data.category] : notification.data.category.replaceAll("_", " ")}`
                      : ""}
                  </span>
                </span>
                {hasTarget ? (
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-5 w-5 shrink-0 text-slate-400"
                    aria-hidden="true"
                  >
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                ) : null}
              </>
            );
            const className =
              "flex w-full items-center gap-3 rounded-2xl border p-4 text-left " +
              (notification.read_at === null
                ? "border-slate-300 bg-white"
                : "border-slate-200 bg-white");
            return (
              <li key={notification.id}>
                {hasTarget ? (
                  <button
                    type="button"
                    className={className}
                    aria-label={`${labelFor(notification.type)} — open`}
                    onClick={() => void openNotification(notification)}
                  >
                    {content}
                  </button>
                ) : (
                  <div className={className}>{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
