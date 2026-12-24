import { useEffect, useState } from "react";
import {
  fetchCurrentUser,
  listChallenges,
  listNotifications,
  logoutUser,
  type PublicUser,
} from "./api.ts";
import { LoginForm, RegisterForm } from "./components/AuthForms.tsx";
import { ChallengesView } from "./components/Challenges.tsx";
import { LeaderboardView } from "./components/Leaderboard.tsx";
import { NotificationsView } from "./components/Notifications.tsx";
import { AuditLogView } from "./components/AuditLog.tsx";
import { LogoLockup, LogoMark } from "./components/Logo.tsx";
import { PlayerHome } from "./components/PlayerHome.tsx";
import { PlayerProfileView } from "./components/Profile.tsx";
import { SupervisorTournamentsView } from "./components/SupervisorTournaments.tsx";
import {
  TournamentDetailView,
  TournamentsView,
} from "./components/Tournaments.tsx";
import { PublicHomeView } from "./components/PublicHome.tsx";
import { NoticesManagerView } from "./components/NoticesManager.tsx";

type View =
  | "home"
  | "login"
  | "register"
  | "challenges"
  | "notifications"
  | "leaderboard"
  | "profile"
  | "tournaments"
  | "tournament"
  | "supervisor";

function NavIcon({ children }: { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-6 w-6"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

function HomeIcon() {
  return (
    <NavIcon>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V21h14V9.5" />
      <path d="M9 21v-6h6v6" />
    </NavIcon>
  );
}

function TrophyIcon() {
  return (
    <NavIcon>
      <path d="M8 21h8M12 17v4" />
      <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" />
      <path d="M7 6H4a2 2 0 0 0 2 4h1M17 6h3a2 2 0 0 1-2 4h-1" />
    </NavIcon>
  );
}

function ChartIcon() {
  return (
    <NavIcon>
      <path d="M5 20v-8M12 20V5M19 20v-5" />
    </NavIcon>
  );
}

function TargetIcon() {
  return (
    <NavIcon>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="0.5" fill="currentColor" />
    </NavIcon>
  );
}

function UserIcon() {
  return (
    <NavIcon>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6" />
    </NavIcon>
  );
}

function BellIcon() {
  return (
    <NavIcon>
      <path d="M6 16v-5a6 6 0 1 1 12 0v5l1.5 3h-15L6 16Z" />
      <path d="M10 21a2 2 0 0 0 4 0" />
    </NavIcon>
  );
}

const VIEW_HASHES: View[] = [
  "home",
  "login",
  "register",
  "challenges",
  "notifications",
  "leaderboard",
  "profile",
  "tournaments",
  "tournament",
  "supervisor",
];

function hashFor(view: View, playerId: number | null, tournamentId: number | null): string {
  if (view === "profile" && playerId !== null) return `#/profile/${playerId}`;
  if (view === "tournament" && tournamentId !== null) return `#/tournament/${tournamentId}`;
  return `#/${view}`;
}

const PUBLIC_SECTIONS = [
  { id: "how", label: "How it works" },
  { id: "events", label: "Events" },
  { id: "community", label: "Community" },
  { id: "courts", label: "Courts" },
  { id: "gallery", label: "Gallery" },
];

function scrollToPublicSection(id: string) {
  const target = document.getElementById(id);
  if (!target) return;
  const reduce =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({
    behavior: reduce ? "auto" : "smooth",
    block: "start",
  });
}

function parseHash(): { view: View; playerId: number | null; tournamentId: number | null } {
  const fallback = { view: "home" as View, playerId: null, tournamentId: null };
  if (typeof window === "undefined") return fallback;
  const parts = window.location.hash.replace(/^#\//, "").split("/").filter(Boolean);
  const candidate = parts[0] as View | undefined;
  if (!candidate || !VIEW_HASHES.includes(candidate)) return fallback;
  const num = (raw: string | undefined): number | null => {
    if (!raw || !/^\d+$/.test(raw)) return null;
    const n = Number(raw);
    return Number.isInteger(n) && n > 0 ? n : null;
  };
  return {
    view: candidate,
    playerId: candidate === "profile" ? num(parts[1]) : null,
    tournamentId: candidate === "tournament" ? num(parts[1]) : null,
  };
}

export default function App() {
  const [initialRoute] = useState(parseHash);
  const [view, setView] = useState<View>(initialRoute.view);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [prefillStudentId, setPrefillStudentId] = useState("");
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [selectedPlayerId, setSelectedPlayerId] = useState<number | null>(
    initialRoute.playerId,
  );
  const [selectedTournamentId, setSelectedTournamentId] = useState<number | null>(
    initialRoute.tournamentId,
  );

  const unauthorizedSupervisor =
    sessionChecked && view === "supervisor" && user?.role !== "supervisor";
  const activeView: View = unauthorizedSupervisor ? "home" : view;

  // Hash routing: address bar mirrors the current view so refresh and
  // browser Back/Forward work. pushState only when the hash differs,
  // which automatically skips entries created by popstate navigation.
  useEffect(() => {
    const hash = hashFor(activeView, selectedPlayerId, selectedTournamentId);
    if (window.location.hash !== hash) {
      if (unauthorizedSupervisor) {
        window.history.replaceState(null, "", hash);
      } else {
        window.history.pushState(null, "", hash);
      }
    }
  }, [
    activeView,
    selectedPlayerId,
    selectedTournamentId,
    unauthorizedSupervisor,
  ]);

  useEffect(() => {
    function onPopState() {
      const route = parseHash();
      setView(route.view);
      if (route.playerId !== null) setSelectedPlayerId(route.playerId);
      if (route.tournamentId !== null) setSelectedTournamentId(route.tournamentId);
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
  const [focusChallengeId, setFocusChallengeId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchCurrentUser()
      .then((current) => {
        if (!cancelled) setUser(current);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setSessionChecked(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (unauthorizedSupervisor) {
      window.history.replaceState(null, "", "#/home");
    }
  }, [unauthorizedSupervisor]);

  async function refreshUnreadCount() {
    if (!user) {
      setUnreadCount(0);
      setPendingCount(0);
      return;
    }
    const [unreadResult, challengesResult] = await Promise.allSettled([
      listNotifications(true),
      listChallenges({ status: "active", limit: 50 }),
    ]);
    if (unreadResult.status === "fulfilled") {
      setUnreadCount(unreadResult.value.length);
    }
    if (challengesResult.status === "fulfilled") {
      setPendingCount(
        challengesResult.value.challenges.filter((c) => {
          if (c.status !== "pending") return false;
          const me = c.players.find((p) => p.id === user.id);
          return (
            (me !== undefined && !me.accepted) ||
            (c.referee?.id === user.id && !c.referee_accepted)
          );
        }).length,
      );
    }
  }

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    Promise.allSettled([listNotifications(true), listChallenges({ status: "active", limit: 50 })])
      .then(([unreadResult, challengesResult]) => {
        if (cancelled) return;
        if (unreadResult.status === "fulfilled") {
          setUnreadCount(unreadResult.value.length);
        }
        if (challengesResult.status === "fulfilled") {
          setPendingCount(
            challengesResult.value.challenges.filter((c) => {
              if (c.status !== "pending") return false;
              const me = c.players.find((p) => p.id === user.id);
              return (
                (me !== undefined && !me.accepted) ||
                (c.referee?.id === user.id && !c.referee_accepted)
              );
            }).length,
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user, activeView]);

  // Single app-level notification stream for the badge: the server sends
  // named `snapshot` frames carrying `unreadCount`. The view-change effect
  // above remains as a fallback (and for challenge pending counts), and
  // reconnecting (`onopen`, incl. browser auto-reconnect) refetches.
  useEffect(() => {
    if (!user || typeof EventSource === "undefined") return;
    const source = new EventSource("/api/events");
    source.addEventListener("snapshot", (event) => {
      try {
        const data = JSON.parse(
          (event as MessageEvent).data,
        ) as { unreadCount?: unknown };
        if (typeof data.unreadCount === "number") {
          setUnreadCount(data.unreadCount);
        }
      } catch {
        // Ignore malformed frames; the view-change refresh is the fallback.
      }
    });
    source.onopen = () => {
      void listNotifications(true)
        .then((rows) => setUnreadCount(rows.length))
        .catch(() => undefined);
    };
    return () => source.close();
  }, [user]);

  async function onLogout() {
    try {
      await logoutUser();
    } catch {
      // Clear local state regardless: the cookie is discarded either way.
    }
    setUser(null);
    setView("home");
  }

  function onSignInSuccess(signedInUser: PublicUser) {
    setUser(signedInUser);
    setLoginNotice(null);
    setView("home");
  }

  function onRegistered(studentId: string) {
    setPrefillStudentId(studentId);
    setLoginNotice("Account created. Sign in with your new account.");
    setView("login");
  }

  function goHome() {
    setView("home");
  }

  function openPlayer(userId: number) {
    setSelectedPlayerId(userId);
    setView("profile");
  }

  function openChallenges(challengeId?: number) {
    setFocusChallengeId(challengeId ?? null);
    setView("challenges");
  }

  function openTournament(id: number) {
    setSelectedTournamentId(id);
    setView("tournament");
  }

  const navClass = (active: boolean) =>
    `min-h-11 shrink-0 whitespace-nowrap rounded-full px-3 text-sm font-semibold ${active ? "bg-white/15 text-ball" : "text-white hover:bg-white/10"}`;

  const bottomTabs = user
    ? [
        { label: "Home", ariaLabel: "Home", icon: <HomeIcon />, active: activeView === "home", onClick: goHome, badge: 0 },
        { label: "Play", ariaLabel: "Challenges", icon: <TargetIcon />, active: activeView === "challenges", onClick: () => openChallenges(), badge: pendingCount },
        { label: "Events", ariaLabel: "Tournaments", icon: <TrophyIcon />, active: activeView === "tournaments" || activeView === "tournament", onClick: () => setView("tournaments"), badge: 0 },
        { label: "Rank", ariaLabel: "Leaderboard", icon: <ChartIcon />, active: activeView === "leaderboard", onClick: () => setView("leaderboard"), badge: 0 },
        {
          label: "Me",
          ariaLabel: "My profile",
          icon: <UserIcon />,
          active: activeView === "profile" && selectedPlayerId === user.id,
          onClick: () => {
            if (user.id !== undefined) openPlayer(user.id);
          },
          badge: 0,
        },
      ]
    : [];

  return (
    <div
      className="flex min-h-dvh flex-col bg-paper text-ink"
    >
      <header className="sticky top-0 z-40 bg-court-deep text-white shadow-md">
        <div className={`mx-auto flex min-h-16 w-full flex-wrap items-center justify-between px-4 ${
          !user && activeView === "home" ? "guest-header max-w-6xl sm:px-6" : "max-w-5xl gap-3"
        }`}>
          <button
            type="button"
            onClick={goHome}
            className="min-h-11 shrink-0 text-left"
          >
            <LogoLockup />
          </button>

          {!sessionChecked ? (
            <span className="text-sm text-white/70" aria-label="Checking session">
              …
            </span>
          ) : user ? (
            <>
              <nav aria-label="Primary" className="hidden items-center gap-1 sm:flex">
                <button
                  type="button"
                  onClick={() => setView("tournaments")}
                  aria-current={activeView === "tournaments" || activeView === "tournament" ? "page" : undefined}
                  className={navClass(activeView === "tournaments" || activeView === "tournament")}
                >
                  Tournaments
                </button>
                <button
                  type="button"
                  onClick={() => setView("leaderboard")}
                  aria-current={activeView === "leaderboard" ? "page" : undefined}
                  className={navClass(activeView === "leaderboard")}
                >
                  Leaderboard
                </button>
                <button
                  type="button"
                  onClick={() => openChallenges()}
                  aria-current={activeView === "challenges" ? "page" : undefined}
                  className={`${navClass(activeView === "challenges")} relative`}
                >
                  Challenges
                  {pendingCount > 0 ? (
                    <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-ball px-1 text-[11px] font-bold text-court-deep">
                      {pendingCount > 99 ? "99+" : pendingCount}
                    </span>
                  ) : null}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (user.id !== undefined) openPlayer(user.id);
                  }}
                  aria-current={activeView === "profile" && selectedPlayerId === user.id ? "page" : undefined}
                  className={navClass(activeView === "profile" && selectedPlayerId === user.id)}
                >
                  Profile
                </button>
                {user.role === "supervisor" ? (
                  <button
                    type="button"
                    onClick={() => setView("supervisor")}
                    aria-current={activeView === "supervisor" ? "page" : undefined}
                    className={navClass(activeView === "supervisor")}
                  >
                    Supervisor
                  </button>
                ) : null}
              </nav>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {user.role === "supervisor" ? (
                  <button
                    type="button"
                    onClick={() => setView("supervisor")}
                    aria-current={activeView === "supervisor" ? "page" : undefined}
                    className="min-h-11 shrink-0 rounded-full bg-ball px-3 text-sm font-bold whitespace-nowrap text-court-deep sm:hidden"
                  >
                    Manage
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setView("notifications")}
                  aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}`}
                  className="relative flex min-h-11 min-w-11 items-center justify-center rounded-full text-white hover:bg-white/10"
                >
                  <BellIcon />
                  {unreadCount > 0 ? (
                    <span className="absolute top-0.5 right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-ball px-1 text-xs font-bold text-court-deep">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  ) : null}
                </button>
                <span className="hidden max-w-32 truncate text-sm font-medium text-white/85 lg:block">
                  {user.name}
                </span>
                <button
                  type="button"
                  onClick={onLogout}
                  aria-label="Sign out"
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full border border-white/40 px-3 text-sm font-semibold whitespace-nowrap text-white md:px-4"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-5 w-5"
                    aria-hidden="true"
                  >
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                    <path d="m16 17 5-5-5-5" />
                    <path d="M21 12H9" />
                  </svg>
                  <span className="hidden md:inline">Sign out</span>
                </button>
              </div>
            </>
          ) : (
            <div className="contents">
              {activeView === "home" ? (
                <nav
                  aria-label="Public sections"
                  className="guest-sections flex items-center justify-between"
                >
                  {PUBLIC_SECTIONS.map((section) => (
                    <button
                      key={section.id}
                      data-section={section.id}
                      type="button"
                      onClick={() => scrollToPublicSection(section.id)}
                      className="min-h-11 min-w-11 rounded-full text-xs font-semibold text-white transition-colors hover:bg-white/10 hover:text-ball sm:px-3 sm:text-sm"
                    >
                      {section.label}
                    </button>
                  ))}
                </nav>
              ) : null}
              <nav aria-label="Account" className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setLoginNotice(null);
                    setView("login");
                  }}
                  className="min-h-11 shrink-0 whitespace-nowrap rounded-full px-4 text-sm font-semibold text-white"
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => setView("register")}
                  className="min-h-11 shrink-0 whitespace-nowrap rounded-full bg-ball px-4 text-sm font-bold text-court-deep"
                >
                  <span className="sm:hidden">Join</span>
                  <span className="hidden sm:inline">Join NPC</span>
                </button>
              </nav>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1">
        {activeView === "home" &&
          (user ? (
            <PlayerHome
              user={user}
              onOpenChallenge={openChallenges}
              onOpenTournament={openTournament}
            />
          ) : (
            <PublicHomeView
              onCreateAccount={() => setView("register")}
              onSignIn={() => {
                setLoginNotice(null);
                setView("login");
              }}
            />
          ))}
        {activeView === "leaderboard" && user && (
          <LeaderboardView
            onSelectPlayer={openPlayer}
            currentUserId={user?.id}
          />
        )}
        {activeView === "profile" && user && selectedPlayerId !== null && (
          <PlayerProfileView
            userId={selectedPlayerId}
            onBack={
              selectedPlayerId === user.id
                ? undefined
                : () => setView("leaderboard")
            }
          />
        )}
        {activeView === "login" && (
          <LoginForm
            initialStudentId={prefillStudentId}
            notice={loginNotice}
            onSuccess={onSignInSuccess}
          />
        )}
        {activeView === "register" && (
          <RegisterForm onRegistered={onRegistered} />
        )}
        {activeView === "challenges" && user && (
          <ChallengesView
            user={user}
            focusChallengeId={focusChallengeId}
            onFocusHandled={() => setFocusChallengeId(null)}
          />
        )}
        {activeView === "notifications" && user && (
          <NotificationsView
            unreadCount={unreadCount}
            onChanged={() => {
              void refreshUnreadCount();
            }}
            onOpenChallenge={openChallenges}
            onOpenTournament={openTournament}
          />
        )}
        {activeView === "tournaments" && user && (
          <TournamentsView onOpen={openTournament} />
        )}
        {activeView === "tournament" && user && selectedTournamentId !== null && (
          <TournamentDetailView
            tournamentId={selectedTournamentId}
            user={user}
            onBack={() => setView("tournaments")}
          />
        )}
        {view === "supervisor" && user?.role === "supervisor" && (
          <>
            <SupervisorTournamentsView onOpenTournament={openTournament} />
            <NoticesManagerView />
            <AuditLogView />
          </>
        )}
      </main>

      {user ? (
        <nav
          aria-label="Mobile"
          className="fixed inset-x-0 bottom-0 z-40 bg-court-deep text-white shadow-[0_-2px_12px_rgba(0,0,0,0.25)] sm:hidden"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div className="mx-auto grid max-w-lg grid-cols-5">
            {bottomTabs.map((tab) => (
              <button
                key={tab.label}
                type="button"
                aria-label={tab.ariaLabel ?? tab.label}
                onClick={tab.onClick}
                aria-current={tab.active ? "page" : undefined}
                className={`relative flex min-h-[60px] flex-col items-center justify-center gap-0.5 px-1 py-2 ${tab.active ? "text-ball" : "text-white/70"}`}
              >
                <span className="relative">
                  {tab.icon}
                  {tab.badge > 0 ? (
                    <span className="absolute -top-1.5 -right-3 flex h-5 min-w-5 items-center justify-center rounded-full bg-ball px-1 text-[11px] font-bold text-court-deep">
                      {tab.badge > 99 ? "99+" : tab.badge}
                    </span>
                  ) : null}
                </span>
                <span className="text-[11px] leading-none font-semibold whitespace-nowrap">
                  {tab.label}
                </span>
              </button>
            ))}
          </div>
        </nav>
      ) : null}

      <footer
        className={`bg-court-deep text-white ${user ? "hidden sm:block" : ""}`}
      >
        <div
          className={`mx-auto flex w-full max-w-5xl items-center justify-center gap-2 px-4 pt-5 ${
            user
              ? "pb-[calc(60px_+_env(safe-area-inset-bottom))] sm:pb-5"
              : "pb-5"
          }`}
        >
          <LogoMark className="h-6 w-6 shrink-0 text-ball" decorative />
          <p className="text-sm text-white/60">
            NUIST Pickleball Club · Fall &amp; Spring seasons
          </p>
        </div>
      </footer>
    </div>
  );
}
