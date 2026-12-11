import { useEffect, useState } from "react";
import {
  listNotices,
  listPublicTeasers,
  type Notice,
  type PublicTeasers,
  type TournamentTeaser,
} from "../api.ts";
import { CATEGORY_LABELS, isCategory } from "../lib/category.ts";
import { LogoMark } from "./Logo.tsx";

function categoryLabel(category: string): string {
  return isCategory(category) ? CATEGORY_LABELS[category] : category;
}

function formatDateRange(startsOn: string, endsOn: string): string {
  const fmt = (value: string) => {
    const d = new Date(`${value}T00:00:00`);
    return Number.isNaN(d.getTime())
      ? value
      : d.toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
          year: "numeric",
        });
  };
  return startsOn === endsOn ? fmt(startsOn) : `${fmt(startsOn)} – ${fmt(endsOn)}`;
}

const STATUS_LABELS: Record<string, string> = {
  registration_open: "Registration open",
  published: "Fixtures published",
  live: "Live now",
  completed: "Completed",
};

function UpcomingCard({
  tournament,
  onSignIn,
}: {
  tournament: TournamentTeaser;
  onSignIn: () => void;
}) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-ball px-3 py-1 text-xs font-bold tracking-wide text-court-deep uppercase">
          {STATUS_LABELS[tournament.status] ?? tournament.status}
        </span>
        <span className="text-sm font-medium text-slate-500">
          {formatDateRange(tournament.starts_on, tournament.ends_on)}
        </span>
      </div>
      <h3 className="font-display mt-3 text-xl font-bold text-ink">
        {tournament.title}
      </h3>
      {tournament.venue ? (
        <p className="mt-1 text-sm text-slate-600">
          {tournament.venue}
        </p>
      ) : null}
      {tournament.categories.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {tournament.categories.map((category) => (
            <span
              key={category}
              className="rounded-full bg-paper px-3 py-1 text-sm font-medium text-court"
            >
              {categoryLabel(category)}
            </span>
          ))}
        </div>
      ) : null}
      <button
        type="button"
        onClick={onSignIn}
        className="mt-4 min-h-11 rounded-full bg-court px-5 text-sm font-semibold text-white"
      >
        Sign in to view details &amp; register
      </button>
    </article>
  );
}

function PastTournamentCard({ tournament }: { tournament: TournamentTeaser }) {
  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="bg-court px-5 py-4">
        <p className="text-sm font-medium text-ball">
          {formatDateRange(tournament.starts_on, tournament.ends_on)}
        </p>
        <h3 className="font-display mt-1 text-xl font-bold text-white">
          {tournament.title}
        </h3>
        {tournament.venue ? (
          <p className="mt-1 text-sm text-white/80">{tournament.venue}</p>
        ) : null}
      </div>
      <div className="p-5">
        {tournament.champions.length > 0 ? (
          <ul className="grid gap-4">
            {tournament.champions.map((entry) => (
              <li key={entry.category}>
                <p className="text-xs font-bold tracking-widest text-slate-500 uppercase">
                  {categoryLabel(entry.category)}
                </p>
                <p className="mt-1 text-base font-semibold text-ink">
                  🏆 {entry.champion}
                </p>
                <p className="text-sm text-slate-600">
                  Runner-up: {entry.runnerUp}
                  {entry.thirdPlace ? ` · 3rd: ${entry.thirdPlace}` : ""}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-base text-slate-600">
            Results are in the members area — sign in to see full brackets
            and scores.
          </p>
        )}
      </div>
    </article>
  );
}

const GALLERY_PLACEHOLDERS = [
  {
    title: "Our courts",
    caption: "Photos of the club courts — coming soon.",
  },
  {
    title: "Match days",
    caption: "Highlights from recent tournaments — coming soon.",
  },
  {
    title: "Community",
    caption: "Club sessions and new-member evenings — coming soon.",
  },
];

const STEPS = [
  {
    title: "Create an account",
    body: "Register with your NUIST student ID. Accounts are for NUIST students only.",
  },
  {
    title: "Play everyday matches",
    body: "Challenge anyone to singles or doubles. Everyone accepts, then the referee records the result and ratings update.",
  },
  {
    title: "Climb the rankings",
    body: "Five season categories, provisional ratings for new players, and seeded tournament brackets every term.",
  },
];

export function PublicHomeView({
  onCreateAccount,
  onSignIn,
}: {
  onCreateAccount: () => void;
  onSignIn: () => void;
}) {
  const [notices, setNotices] = useState<Notice[] | null>(null);
  const [teasers, setTeasers] = useState<PublicTeasers | null>(null);

  useEffect(() => {
    let cancelled = false;
    listNotices()
      .then((rows) => {
        if (!cancelled) setNotices(rows);
      })
      .catch(() => {
        if (!cancelled) setNotices([]);
      });
    listPublicTeasers()
      .then((data) => {
        if (!cancelled) setTeasers(data);
      })
      .catch(() => {
        if (!cancelled) setTeasers({ upcoming: [], past: [] });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div>
      {/* Hero */}
      <section className="bg-court-deep text-white">
        <div className="mx-auto w-full max-w-5xl px-4 py-14 sm:py-20">
          <LogoMark className="h-16 w-16 text-ball" />
          <h1 className="font-display mt-6 max-w-2xl text-4xl font-bold tracking-tight sm:text-5xl">
            Pickleball at NUIST
          </h1>
          <p className="mt-4 max-w-xl text-lg text-white/85">
            Play daily matches, climb the season rankings, and compete in
            supervisor-run tournaments — built for NUIST students.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={onCreateAccount}
              className="min-h-12 flex-1 rounded-full bg-ball px-6 text-base font-bold text-court-deep sm:flex-none sm:px-8"
            >
              Create account
            </button>
            <button
              type="button"
              onClick={onSignIn}
              className="min-h-12 flex-1 rounded-full border border-white/50 px-6 text-base font-semibold text-white sm:flex-none sm:px-8"
            >
              Sign in
            </button>
          </div>
          <ul className="mt-10 flex flex-wrap gap-2 text-sm font-medium">
            <li className="rounded-full bg-white/10 px-4 py-2">
              5 ranking categories
            </li>
            <li className="rounded-full bg-white/10 px-4 py-2">
              Fall + Spring seasons
            </li>
            <li className="rounded-full bg-white/10 px-4 py-2">
              Live tournament scoring
            </li>
          </ul>
        </div>
      </section>

      <div className="mx-auto w-full max-w-5xl px-4">
        {/* Notices */}
        <section aria-labelledby="notices-heading" className="py-10">
          <h2
            id="notices-heading"
            className="font-display text-2xl font-bold text-ink"
          >
            Club notices
          </h2>
          {notices === null ? (
            <p className="mt-3 text-base text-slate-500">Loading…</p>
          ) : notices.length === 0 ? (
            <p className="mt-3 text-base text-slate-600">
              No notices yet. Check back soon — tournament announcements and
              court updates will appear here.
            </p>
          ) : (
            <div className="mt-4 grid gap-4">
              {notices.map((notice) => (
                <article
                  key={notice.id}
                  className={`rounded-2xl border bg-white p-5 shadow-sm ${
                    notice.pinned ? "border-l-4 border-l-ball" : "border-slate-200"
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {notice.pinned ? (
                      <span className="rounded-full bg-ball px-3 py-1 text-xs font-bold tracking-wide text-court-deep uppercase">
                        Pinned
                      </span>
                    ) : null}
                    <h3 className="text-lg font-bold text-ink">
                      {notice.title}
                    </h3>
                  </div>
                  <p className="mt-2 whitespace-pre-line text-base text-slate-700">
                    {notice.body}
                  </p>
                  <p className="mt-3 text-sm text-slate-500">
                    {new Date(notice.created_at).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Upcoming tournaments */}
        <section aria-labelledby="upcoming-heading" className="pb-10">
          <h2
            id="upcoming-heading"
            className="font-display text-2xl font-bold text-ink"
          >
            Next tournaments
          </h2>
          {teasers === null ? (
            <p className="mt-3 text-base text-slate-500">Loading…</p>
          ) : teasers.upcoming.length === 0 ? (
            <p className="mt-3 text-base text-slate-600">
              No upcoming tournaments announced yet. Notices above will share
              registration dates as soon as they open.
            </p>
          ) : (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {teasers.upcoming.map((tournament) => (
                <UpcomingCard
                  key={tournament.id}
                  tournament={tournament}
                  onSignIn={onSignIn}
                />
              ))}
            </div>
          )}
        </section>

        {/* About the courts */}
        <section aria-labelledby="courts-heading" className="pb-10">
          <h2
            id="courts-heading"
            className="font-display text-2xl font-bold text-ink"
          >
            About our courts
          </h2>
          <div className="mt-4 rounded-2xl bg-court p-6 text-white sm:p-8">
            <p className="max-w-2xl text-base text-white/90">
              The club plays on courts reserved for members through the season.
              New to pickleball? Create an account, challenge a fellow student
              to an everyday match, and your rating is provisional until you
              have played enough games to be ranked.
            </p>
            <ul className="mt-6 grid gap-3 text-base sm:grid-cols-3">
              <li className="rounded-xl bg-white/10 p-4">
                <strong className="block font-display">Everyday play</strong>
                <span className="text-white/80">
                  Singles &amp; doubles challenges any time, refereed by a
                  fellow member.
                </span>
              </li>
              <li className="rounded-xl bg-white/10 p-4">
                <strong className="block font-display">Tournaments</strong>
                <span className="text-white/80">
                  Seeded brackets, scheduled fixtures, and live scoring each
                  term.
                </span>
              </li>
              <li className="rounded-xl bg-white/10 p-4">
                <strong className="block font-display">For members</strong>
                <span className="text-white/80">
                  Leaderboards, profiles, and live scores are in the members
                  area.
                </span>
              </li>
            </ul>
            <p className="mt-6 text-sm text-white/60">
              Court location, hours, and equipment details will be added here
              by the club supervisors.
            </p>
          </div>
        </section>

        {/* Past tournaments */}
        <section aria-labelledby="past-heading" className="pb-10">
          <h2
            id="past-heading"
            className="font-display text-2xl font-bold text-ink"
          >
            Previous tournaments
          </h2>
          {teasers === null ? (
            <p className="mt-3 text-base text-slate-500">Loading…</p>
          ) : teasers.past.length === 0 ? (
            <p className="mt-3 text-base text-slate-600">
              No completed tournaments yet — the first champions will be
              celebrated here.
            </p>
          ) : (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {teasers.past.map((tournament) => (
                <PastTournamentCard key={tournament.id} tournament={tournament} />
              ))}
            </div>
          )}
        </section>

        {/* Gallery */}
        <section aria-labelledby="gallery-heading" className="pb-10">
          <h2
            id="gallery-heading"
            className="font-display text-2xl font-bold text-ink"
          >
            Gallery
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {GALLERY_PLACEHOLDERS.map((item) => (
              <figure
                key={item.title}
                className="rounded-2xl border border-dashed border-slate-300 bg-white p-6"
              >
                <div className="flex h-32 items-center justify-center rounded-xl bg-paper">
                  <LogoMark className="h-12 w-12 text-court/40" />
                </div>
                <figcaption className="mt-4">
                  <strong className="block text-base text-ink">
                    {item.title}
                  </strong>
                  <span className="text-sm text-slate-600">{item.caption}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section aria-labelledby="how-heading" className="pb-14">
          <h2
            id="how-heading"
            className="font-display text-2xl font-bold text-ink"
          >
            How it works
          </h2>
          <ol className="mt-4 grid gap-4 sm:grid-cols-3">
            {STEPS.map((step, index) => (
              <li
                key={step.title}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-ball font-display text-base font-bold text-court-deep">
                  {index + 1}
                </span>
                <strong className="mt-3 block text-base text-ink">
                  {step.title}
                </strong>
                <p className="mt-1 text-base text-slate-600">{step.body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={onCreateAccount}
              className="min-h-12 flex-1 rounded-full bg-court px-6 text-base font-semibold text-white sm:flex-none sm:px-8"
            >
              Create account
            </button>
            <button
              type="button"
              onClick={onSignIn}
              className="min-h-12 flex-1 rounded-full border border-slate-300 bg-white px-6 text-base font-semibold text-ink sm:flex-none sm:px-8"
            >
              Sign in
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
