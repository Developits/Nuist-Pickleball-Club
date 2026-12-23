import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  listNotices,
  listPublicTeasers,
  type Notice,
  type PublicTeasers,
  type TournamentTeaser,
} from "../api.ts";
import { CATEGORY_LABELS, isCategory } from "../lib/category.ts";

const AMAP_URL = "https://surl.amap.com/2Kr67FH01s513";
const COURTS_IMAGE = "/nuist-courts.webp";
const COURTS_PREVIEW = "/nuist-courts-720.webp";
const INVITE_EXPIRES = Date.parse("2026-12-30T00:00:00+08:00");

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

const HERO_FACTS = [
  { value: "05", label: "Ranking categories" },
  { value: "02", label: "Fall + Spring seasons" },
  { value: "1v1 / 2v2", label: "Singles & doubles" },
  { value: "LIVE", label: "Tournament scoring" },
];

const STEPS = [
  {
    title: "Create an account",
    body: "Register with your student ID.",
  },
  {
    title: "Play everyday matches",
    body: "Challenge anyone. Everyone accepts, the referee records it.",
  },
  {
    title: "Climb the rankings",
    body: "Ratings update after every official result.",
  },
];

interface GalleryItem {
  id: string;
  kicker: string;
  title: string;
  caption: string;
  position?: string;
}

const GALLERY_ITEMS: GalleryItem[] = [
  {
    id: "high-five",
    kicker: "Club life",
    title: "Courtside high fives",
    caption: "Players exchange high fives beside the indoor courts.",
  },
  {
    id: "volley",
    kicker: "Practice",
    title: "At the net",
    caption: "A player raises his paddle as the pink ball crosses the court.",
    position: "50% 65%",
  },
  {
    id: "briefing",
    kicker: "Match day",
    title: "Before the serve",
    caption: "Two players meet with an official at the net.",
    position: "70% 50%",
  },
  {
    id: "courts",
    kicker: "Our courts",
    title: "Campus from above",
    caption: "A bird’s-eye view of the three public pickleball courts at NUIST.",
  },
  {
    id: "return",
    kicker: "Match day",
    title: "The return",
    caption: "A player in a white cap draws his paddle back for a forehand.",
    position: "50% 38%",
  },
  {
    id: "team",
    kicker: "PPA Asia 125",
    title: "Together in Nanjing",
    caption: "The team poses at the 2026 Skechers Nanjing Challenger.",
  },
  {
    id: "chase",
    kicker: "Practice",
    title: "Chasing the ball",
    caption: "A player in blue moves forward under the trees.",
    position: "50% 61%",
  },
  {
    id: "outdoor",
    kicker: "Doubles",
    title: "In the sunshine",
    caption: "One partner reaches for a shot as the other covers the court.",
  },
  {
    id: "ready",
    kicker: "Practice",
    title: "Ready position",
    caption: "A player in red and black waits behind the net, paddle in hand.",
    position: "50% 70%",
  },
  {
    id: "doubles",
    kicker: "Match day",
    title: "Side by side",
    caption: "Doubles partners prepare for the next shot on the blue indoor court.",
    position: "68% 50%",
  },
];

function CourtPlaceholder({ compact = false }: { compact?: boolean }) {
  const id = useId();
  return (
    <svg
      viewBox="0 0 520 420"
      className={compact ? "h-36 w-full" : "h-full min-h-64 w-full"}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={`${id}-surface`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#14785b" />
          <stop offset="0.55" stopColor="#0b4938" />
          <stop offset="1" stopColor="#071f19" />
        </linearGradient>
        <radialGradient id={`${id}-glow`} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#c6f44d" stopOpacity="0.45" />
          <stop offset="1" stopColor="#c6f44d" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="520" height="420" fill={`url(#${id}-surface)`} />
      <g fill="none" stroke="#f8f8f3" strokeOpacity="0.76" strokeWidth="3">
        <rect x="42" y="44" width="436" height="332" rx="6" />
        <path d="M42 210h436M260 44v332M42 132h436M42 288h436" />
        <rect x="108" y="132" width="304" height="156" rx="2" />
        <path d="M176 132v156M344 132v156" />
      </g>
      <g transform="rotate(-18 380 130)" opacity="0.95">
        <rect x="330" y="62" width="94" height="118" rx="42" fill="#071f19" stroke="#c6f44d" strokeWidth="5" />
        <rect x="366" y="174" width="24" height="78" rx="12" fill="#071f19" stroke="#c6f44d" strokeWidth="4" />
        <circle cx="356" cy="104" r="5" fill="#c6f44d" />
        <circle cx="382" cy="96" r="5" fill="#c6f44d" />
        <circle cx="402" cy="126" r="5" fill="#c6f44d" />
        <circle cx="358" cy="144" r="5" fill="#c6f44d" />
      </g>
      <circle cx="112" cy="300" r="58" fill={`url(#${id}-glow)`} />
      <circle cx="112" cy="300" r="28" fill="#c6f44d" />
      <circle cx="102" cy="292" r="3.5" fill="#071f19" />
      <circle cx="121" cy="292" r="3.5" fill="#071f19" />
      <circle cx="111" cy="307" r="3.5" fill="#071f19" />
      <circle cx="126" cy="310" r="3.5" fill="#071f19" />
      <circle cx="98" cy="311" r="3.5" fill="#071f19" />
    </svg>
  );
}

function GalleryArt({ item, fullSize = false }: { item: GalleryItem; fullSize?: boolean }) {
  const [failed, setFailed] = useState(false);
  const court = item.id === "courts";
  const image = court ? COURTS_IMAGE : `/npc-${item.id}.webp`;
  const thumbnail = court ? COURTS_PREVIEW : `/npc-${item.id}-small.webp`;
  if (!failed) {
    return (
      <img
        src={fullSize ? image : thumbnail}
        style={{ objectPosition: fullSize ? "center" : item.position }}
        onError={() => setFailed(true)}
        alt=""
        loading={fullSize ? "eager" : "lazy"}
        decoding="async"
        className="gallery-art gallery-art--photo"
      />
    );
  }
  return (
    <span
      className="gallery-art"
      aria-hidden="true"
    >
      <CourtPlaceholder compact />
    </span>
  );
}

function UpcomingCard({
  tournament,
  onSignIn,
}: {
  tournament: TournamentTeaser;
  onSignIn: () => void;
}) {
  return (
    <article
      className="public-event-card flex flex-col items-start justify-between gap-5 md:only:flex-row md:only:items-center"
      data-reveal
    >
      <div className="min-w-0">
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
          <p className="mt-1 text-sm text-slate-600">{tournament.venue}</p>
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
      </div>
      <button
        type="button"
        onClick={onSignIn}
        className="public-button public-button--dark md:shrink-0"
      >
        Sign in to view details &amp; register
      </button>
    </article>
  );
}

function PastTournamentCard({ tournament }: { tournament: TournamentTeaser }) {
  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" data-reveal>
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
                  Champion: {entry.champion}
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
            Sign in for full results.
          </p>
        )}
      </div>
    </article>
  );
}

function GalleryViewer({
  items,
  activeIndex,
  onClose,
  onChange,
}: {
  items: GalleryItem[];
  activeIndex: number | null;
  onClose: () => void;
  onChange: (index: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const open = activeIndex !== null;
  useLayoutEffect(() => {
    const node = dialog.current;
    if (!open || !node) return;
    node.showModal();
    return () => node.close();
  }, [open]);
  if (activeIndex === null) return null;
  const item = items[activeIndex];
  if (!item) return null;
  const move = (delta: number) => {
    onChange((activeIndex + delta + items.length) % items.length);
  };

  return (
    <dialog
      ref={dialog}
      className="gallery-dialog m-auto w-full max-w-4xl bg-transparent p-3 text-white backdrop:bg-court-deep/95"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gallery-viewer-title"
      onClick={onClose}
    >
      <div
        className="rounded-3xl border border-white/15 bg-court p-4 sm:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-bold tracking-[0.22em] text-ball uppercase">
            {item.kicker} · {activeIndex + 1}/{items.length}
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close gallery"
            className="public-icon-button"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <div className="mt-4 overflow-hidden rounded-2xl">
          <GalleryArt key={item.id} item={item} fullSize />
        </div>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="gallery-viewer-title" className="font-display text-2xl font-bold">
              {item.title}
            </h2>
            <p className="mt-1 max-w-xl text-sm text-white/75">{item.caption}</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => move(-1)}
              aria-label="Previous gallery image"
              className="public-icon-button"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => move(1)}
              aria-label="Next gallery image"
              className="public-icon-button"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}

export function PublicHomeView({
  onCreateAccount,
  onSignIn,
}: {
  onCreateAccount: () => void;
  onSignIn: () => void;
}) {
  const [notices, setNotices] = useState<Notice[] | null>(null);
  const [teasers, setTeasers] = useState<PublicTeasers | null>(null);
  const [noticeError, setNoticeError] = useState(false);
  const [teaserError, setTeaserError] = useState(false);
  const [activePhoto, setActivePhoto] = useState<number | null>(null);
  const [showInvite, setShowInvite] = useState(() => Date.now() < INVITE_EXPIRES);

  useEffect(() => {
    if (!showInvite) return;
    const timer = window.setTimeout(() => setShowInvite(false), INVITE_EXPIRES - Date.now());
    return () => window.clearTimeout(timer);
  }, [showInvite]);

  useEffect(() => {
    let cancelled = false;
    listNotices()
      .then((rows) => {
        if (!cancelled) setNotices(rows);
      })
      .catch(() => {
        if (!cancelled) {
          setNotices([]);
          setNoticeError(true);
        }
      });
    listPublicTeasers()
      .then((data) => {
        if (!cancelled) setTeasers(data);
      })
      .catch(() => {
        if (!cancelled) {
          setTeasers({ upcoming: [], past: [] });
          setTeaserError(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (activePhoto === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActivePhoto(null);
      if (event.key === "ArrowRight") {
        setActivePhoto((current) =>
          current === null ? null : (current + 1) % GALLERY_ITEMS.length,
        );
      }
      if (event.key === "ArrowLeft") {
        setActivePhoto((current) =>
          current === null
            ? null
            : (current - 1 + GALLERY_ITEMS.length) % GALLERY_ITEMS.length,
        );
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
    };
  }, [activePhoto]);

  useEffect(() => {
    const elements = Array.from(
      document.querySelectorAll<HTMLElement>("[data-reveal]"),
    );
    const reduce =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || typeof IntersectionObserver === "undefined") {
      elements.forEach((element) => element.classList.add("is-visible"));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 },
    );
    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [notices, teasers]);

  const hasUpdates =
    (notices?.length ?? 0) > 0 ||
    (teasers?.upcoming.length ?? 0) > 0 ||
    noticeError ||
    teaserError;

  return (
    <div className="public-home">
      <section className="public-hero" aria-labelledby="public-hero-heading">
        <div className="public-hero-ball" aria-hidden="true" />
        <div className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-7 px-4 py-8 sm:px-6 sm:py-12 md:grid-cols-[1.05fr_0.95fr] lg:gap-10 lg:py-16">
          <div className="relative z-10">
            <div className="flex items-center gap-3">
              <p className="text-xs font-bold tracking-[0.16em] text-ball uppercase">
                NUIST Pickleball Club
              </p>
            </div>
            <h1
              id="public-hero-heading"
              className="mt-4 leading-[0.95] font-extrabold tracking-tight"
            >
              <span className="block">YOUR CAMPUS.</span>
              <span className="block text-ball">YOUR COURT.</span>
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-white/80">
              Find your next match and meet the NUIST pickleball community.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={onCreateAccount}
                className="public-button public-button--lime"
              >
                Join NPC
                <span aria-hidden="true">↗</span>
              </button>
              <button
                type="button"
                onClick={onSignIn}
                className="public-button public-button--outline"
              >
                Sign in
              </button>
            </div>
            <p className="mt-6 text-sm text-white/65">
              Public courts · First come, first served
            </p>
          </div>
          <div className="public-hero-frame relative z-10">
            <img
              src="/npc-doubles.webp"
              srcSet="/npc-doubles-small.webp 640w, /npc-doubles.webp 1280w"
              sizes="(min-width: 1152px) 506px, (min-width: 768px) 45vw, 100vw"
              width={1280}
              height={853}
              fetchPriority="high"
              alt="Two doubles partners poised for a return on a blue indoor pickleball court."
            />
            <div className="public-hero-tag">
              <span className="h-2 w-2 rounded-full bg-ball" aria-hidden="true" />
              NUIST · Match day
            </div>
          </div>
        </div>
      </section>

      <section aria-label="Club facts" className="border-y border-slate-200 bg-white">
        <div className="mx-auto grid w-full max-w-6xl grid-cols-2 sm:grid-cols-4">
          {HERO_FACTS.map((fact) => (
            <div key={fact.label} className="px-5 py-5 sm:px-6 sm:py-6" data-reveal>
              <p className="font-display text-2xl font-bold text-court-deep sm:text-3xl">
                {fact.value}
              </p>
              <p className="mt-1 text-sm text-slate-600">{fact.label}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <section id="how" aria-labelledby="how-heading" className="pt-10 sm:pt-14">
          <div data-reveal>
            <p className="public-kicker">Simple to start</p>
            <h2
              id="how-heading"
              className="font-display mt-2 text-3xl font-bold text-ink sm:text-4xl"
            >
              How it works
            </h2>
          </div>
          <ol className="mt-6 grid gap-4 sm:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title} className="public-step-card" data-reveal>
                <span className="public-step-number">{String(index + 1).padStart(2, "0")}</span>
                <strong className="mt-4 block text-lg text-ink">{step.title}</strong>
                <p className="mt-1 text-base text-slate-600">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {hasUpdates ? (
          <section id="events" aria-labelledby="happening-heading" className="pt-10 sm:pt-14">
            <div className="flex flex-wrap items-end justify-between gap-3" data-reveal>
              <div>
                <p className="public-kicker">Club pulse</p>
                <h2
                  id="happening-heading"
                  className="font-display mt-2 text-3xl font-bold text-ink sm:text-4xl"
                >
                  What&apos;s happening
                </h2>
              </div>
            </div>

            {teaserError || noticeError ? (
              <p role="status" className="mt-4 text-sm text-slate-600">
                Club updates are unavailable right now. Please try again shortly.
              </p>
            ) : null}

            <div className="mt-6 grid gap-4 empty:hidden md:grid-cols-2">
              {teasers?.upcoming.map((tournament) => (
                <UpcomingCard
                  key={`event-${tournament.id}`}
                  tournament={tournament}
                  onSignIn={onSignIn}
                />
              ))}
              {notices?.map((notice) => (
                <article
                  key={`notice-${notice.id}`}
                  className="public-event-card flex flex-col"
                  data-pinned={notice.pinned || undefined}
                  data-reveal
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {notice.pinned ? (
                      <span className="rounded-full bg-ball px-3 py-1 text-xs font-bold tracking-wide text-court-deep uppercase">
                        Pinned
                      </span>
                    ) : null}
                    <h3 className="text-lg font-bold text-ink">{notice.title}</h3>
                  </div>
                  <p className="mt-2 whitespace-pre-line text-base text-slate-700">
                    {notice.body}
                  </p>
                  <p className="mt-auto pt-3 text-sm text-slate-500">
                    {new Date(notice.created_at).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </p>
                </article>
              ))}
            </div>
          </section>
        ) : null}

        <section id="community" aria-labelledby="community-heading" className="pt-10 sm:pt-14">
          <div className="flex flex-wrap items-center justify-between gap-5 rounded-3xl bg-court-deep p-5 text-white sm:p-8">
            <div className="min-w-0 flex-[1_1_16rem]">
              <p className="public-kicker text-ball">Community</p>
              <h2 id="community-heading" className="mt-2 font-display text-3xl font-bold sm:text-4xl">
                Find a doubles partner
              </h2>
              <p className="mt-3 max-w-md text-white/85">
                {showInvite
                  ? "Scan in WeChat to join the club chat. On your phone, save the code and open it from your album in WeChat Scan."
                  : "Meet other players at the public courts and ask a club member for a fresh WeChat invite."}
              </p>
              {showInvite && <p className="mt-3 text-sm text-ball">Invite expires December 30, 2026.</p>}
            </div>
            {showInvite && (
              <img src="/wechat-group.png" alt="NUIST Pickleball Club WeChat group QR code"
                width="224" height="224" className="mx-auto rounded-xl sm:mx-0" />
            )}
          </div>
        </section>

        <section aria-labelledby="courts-heading" id="courts" className="py-12 sm:py-16">
          <div className="grid grid-cols-1 gap-6 rounded-3xl bg-court-deep p-5 text-white sm:p-8 md:grid-cols-[1.1fr_0.9fr] md:items-center">
            <div data-reveal>
              <p className="public-kicker text-ball">Find the court</p>
              <h2
                id="courts-heading"
                className="font-display mt-2 text-3xl font-bold sm:text-4xl"
              >
                Open courts. First come, first served.
              </h2>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-white/80">
                Our pickleball courts are public and open to everyone. Bring a paddle, meet a partner and play.
              </p>
              <ul className="mt-5 flex flex-wrap gap-2 text-sm font-medium">
                <li className="rounded-full bg-white/10 px-3 py-1.5">Outdoor</li>
                <li className="rounded-full bg-white/10 px-3 py-1.5">Public access</li>
                <li className="rounded-full bg-white/10 px-3 py-1.5">Singles &amp; doubles</li>
              </ul>
              <a
                href={AMAP_URL}
                target="_blank"
                rel="noreferrer"
                className="public-button public-button--lime mt-6 inline-flex"
              >
                Open in Amap
                <span aria-hidden="true">↗</span>
              </a>
            </div>
            <div className="overflow-hidden rounded-2xl border border-white/15" data-reveal>
              <img
                src={COURTS_IMAGE}
                srcSet={`${COURTS_PREVIEW} 720w, ${COURTS_IMAGE} 1462w`}
                sizes="(min-width: 768px) 42vw, 100vw"
                width={1462}
                height={704}
                loading="lazy"
                className="h-auto w-full"
                alt="Overhead view of three NUIST pickleball courts with a pink center court flanked by two blue courts."
              />
            </div>
          </div>
        </section>

        {teasers && teasers.past.length > 0 ? (
          <section aria-labelledby="past-heading" className="pb-12 sm:pb-16">
            <div data-reveal>
              <p className="public-kicker">From the archive</p>
              <h2
                id="past-heading"
                className="font-display mt-2 text-3xl font-bold text-ink sm:text-4xl"
              >
                Previous tournaments
              </h2>
            </div>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {teasers.past.map((tournament) => (
                <PastTournamentCard key={tournament.id} tournament={tournament} />
              ))}
            </div>
          </section>
        ) : null}

        <section aria-labelledby="gallery-heading" id="gallery" className="pb-12 sm:pb-16">
          <div className="flex flex-wrap items-end justify-between gap-3" data-reveal>
            <div>
              <p className="public-kicker">Club life</p>
              <h2
                id="gallery-heading"
                className="font-display mt-2 text-3xl font-bold text-ink sm:text-4xl"
              >
                On the court
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setActivePhoto(0)}
              aria-haspopup="dialog"
              className="min-h-11 rounded-full bg-court-deep px-5 text-sm font-semibold text-white hover:text-ball"
            >
              View all photos
            </button>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {GALLERY_ITEMS.slice(0, 4).map((item, index) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActivePhoto(index)}
                aria-label={`Open gallery image: ${item.title}`}
                aria-haspopup="dialog"
                className="public-gallery-card"
                data-reveal
              >
                <GalleryArt item={item} />
                <span className="public-gallery-caption">
                  <span className="text-xs font-bold tracking-[0.18em] text-ball uppercase">
                    {item.kicker}
                  </span>
                  <span className="mt-1 block text-sm font-semibold text-white sm:text-lg">
                    {item.title}
                  </span>
                </span>
                <span className="public-gallery-expand" aria-hidden="true">
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M8 3H3v5M16 3h5v5M8 21H3v-5M21 16v5h-5" />
                  </svg>
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>

      <GalleryViewer
        items={GALLERY_ITEMS}
        activeIndex={activePhoto}
        onClose={() => setActivePhoto(null)}
        onChange={setActivePhoto}
      />
    </div>
  );
}
