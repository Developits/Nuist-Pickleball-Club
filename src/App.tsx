import { useEffect, useState } from "react";
import {
  fetchCurrentUser,
  listNotifications,
  logoutUser,
  type PublicUser,
} from "./api.ts";
import { LoginForm, RegisterForm } from "./components/AuthForms.tsx";
import { ChallengesView } from "./components/Challenges.tsx";
import {
  LeaderboardHighlights,
  LeaderboardView,
  RecentResultsHighlights,
} from "./components/Leaderboard.tsx";
import { NotificationsView } from "./components/Notifications.tsx";
import { AuditLogView } from "./components/AuditLog.tsx";
import { PlayerHome } from "./components/PlayerHome.tsx";
import { PlayerProfileView } from "./components/Profile.tsx";
import { SupervisorTournamentsView } from "./components/SupervisorTournaments.tsx";
import {
  TournamentDetailView,
  TournamentsListSection,
  TournamentsView,
} from "./components/Tournaments.tsx";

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

function HomeView({
  user,
  onCreateAccount,
  onSignIn,
  onViewChallenges,
  onOpenLeaderboard,
  onSelectPlayer,
  onOpenTournament,
}: {
  user: PublicUser | null;
  onCreateAccount: () => void;
  onSignIn: () => void;
  onViewChallenges: () => void;
  onOpenLeaderboard: () => void;
  onSelectPlayer: (userId: number) => void;
  onOpenTournament: (id: number) => void;
}) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="text-4xl font-bold tracking-tight text-slate-900">
        Play pickleball. Climb the rankings.
      </h1>
      <p className="mt-3 max-w-xl text-lg text-slate-600">
        Record everyday matches with friends, build your season rating in
        five categories, and follow supervisor-run tournaments with live
        scores — all for NUIST students.
      </p>

      {user ? (
        <div className="mt-6 rounded-2xl bg-emerald-50 px-5 py-4">
          <p className="text-base text-emerald-900">
            Signed in as <strong>{user.name}</strong>. Create a challenge,
            accept invitations, and track results.
          </p>
          <button
            type="button"
            onClick={onViewChallenges}
            className="mt-3 min-h-11 shrink-0 whitespace-nowrap rounded-full bg-slate-900 px-5 text-base font-semibold text-white"
          >
            View challenges
          </button>
        </div>
      ) : (
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={onCreateAccount}
            className="min-h-12 flex-1 rounded-full bg-slate-900 px-6 text-base font-semibold text-white"
          >
            Create account
          </button>
          <button
            type="button"
            onClick={onSignIn}
            className="min-h-12 flex-1 rounded-full border border-slate-300 px-6 text-base font-semibold text-slate-900"
          >
            Sign in
          </button>
        </div>
      )}

      <div className="mt-10 grid gap-4">
        <TournamentsListSection onOpen={onOpenTournament} />
        <LeaderboardHighlights
          onOpen={onOpenLeaderboard}
          onSelectPlayer={onSelectPlayer}
        />
        <RecentResultsHighlights />
      </div>

      <section className="mt-10">
        <h2 className="text-xl font-semibold text-slate-900">How it works</h2>
        <ol className="mt-3 grid gap-3 text-base text-slate-600 sm:grid-cols-3">
          <li className="rounded-2xl border border-slate-200 p-4">
            <strong className="block text-slate-900">1. Create a challenge</strong>
            Pick singles or doubles, your partner and opponents, and a
            referee.
          </li>
          <li className="rounded-2xl border border-slate-200 p-4">
            <strong className="block text-slate-900">2. Everyone accepts</strong>
            Players and the referee accept before the match can start.
          </li>
          <li className="rounded-2xl border border-slate-200 p-4">
            <strong className="block text-slate-900">3. Referee records it</strong>
            The referee enters the result and season ratings update.
          </li>
        </ol>
      </section>
    </div>
  );
}

export default function App() {
  const [view, setView] = useState<View>("home");
  const [user, setUser] = useState<PublicUser | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [prefillStudentId, setPrefillStudentId] = useState("");
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [selectedPlayerId, setSelectedPlayerId] = useState<number | null>(null);
  const [selectedTournamentId, setSelectedTournamentId] = useState<number | null>(
    null,
  );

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

  async function refreshUnreadCount() {
    if (!user) {
      setUnreadCount(0);
      return;
    }
    try {
      const unread = await listNotifications(true);
      setUnreadCount(unread.length);
    } catch {
      setUnreadCount(0);
    }
  }

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    listNotifications(true)
      .then((unread) => {
        if (!cancelled) setUnreadCount(unread.length);
      })
      .catch(() => {
        if (!cancelled) setUnreadCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [user, view]);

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

  function openTournament(id: number) {
    setSelectedTournamentId(id);
    setView("tournament");
  }

  return (
    <div className="min-h-dvh bg-white text-slate-900">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex min-h-16 w-full max-w-5xl flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2 sm:flex-nowrap sm:py-0">
          <button
            type="button"
            onClick={goHome}
            className="min-h-11 shrink-0 whitespace-nowrap text-left text-sm font-bold tracking-tight sm:text-base"
          >
            NUIST Pickleball Club
          </button>

          {!sessionChecked ? (
            <span className="text-sm text-slate-500" aria-label="Checking session">
              …
            </span>
          ) : user ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setView("tournaments")}
                className="min-h-11 shrink-0 whitespace-nowrap rounded-full px-3 text-sm font-semibold text-slate-700"
              >
                Tournaments
              </button>
              {user.role === "supervisor" ? (
                <button
                  type="button"
                  onClick={() => setView("supervisor")}
                  className="min-h-11 shrink-0 whitespace-nowrap rounded-full px-3 text-sm font-semibold text-slate-700"
                >
                  Supervisor
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setView("leaderboard")}
                className="min-h-11 shrink-0 whitespace-nowrap rounded-full px-3 text-sm font-semibold text-slate-700"
              >
                Leaderboard
              </button>
              <button
                type="button"
                onClick={() => setView("challenges")}
                className="min-h-11 shrink-0 whitespace-nowrap rounded-full px-3 text-sm font-semibold text-slate-700"
              >
                Challenges
              </button>
              <button
                type="button"
                onClick={() => setView("notifications")}
                className="min-h-11 shrink-0 whitespace-nowrap rounded-full px-3 text-sm font-semibold text-slate-700"
                aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}`}
              >
                Notifications{unreadCount > 0 ? ` (${unreadCount})` : ""}
              </button>
              <span className="hidden max-w-32 truncate text-sm font-medium text-slate-700 lg:block">
                {user.name}
              </span>
              <button
                type="button"
                onClick={onLogout}
                className="min-h-11 shrink-0 whitespace-nowrap rounded-full border border-slate-300 px-4 text-sm font-semibold"
              >
                Sign out
              </button>
            </div>
          ) : (
            <nav aria-label="Account" className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setView("tournaments")}
                className="min-h-11 shrink-0 whitespace-nowrap rounded-full px-4 text-sm font-semibold text-slate-700"
              >
                Tournaments
              </button>
              <button
                type="button"
                onClick={() => setView("leaderboard")}
                className="min-h-11 shrink-0 whitespace-nowrap rounded-full px-4 text-sm font-semibold text-slate-700"
              >
                Leaderboard
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginNotice(null);
                  setView("login");
                }}
                className="min-h-11 shrink-0 whitespace-nowrap rounded-full px-4 text-sm font-semibold text-slate-700"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => setView("register")}
                className="min-h-11 shrink-0 whitespace-nowrap rounded-full bg-slate-900 px-4 text-sm font-semibold text-white"
              >
                Create account
              </button>
            </nav>
          )}
        </div>
      </header>

      <main>
        {view === "home" &&
          (user ? (
            <PlayerHome
              user={user}
              onViewChallenges={() => setView("challenges")}
            />
          ) : (
            <HomeView
              user={null}
              onCreateAccount={() => setView("register")}
              onSignIn={() => {
                setLoginNotice(null);
                setView("login");
              }}
              onViewChallenges={() => setView("challenges")}
              onOpenLeaderboard={() => setView("leaderboard")}
              onSelectPlayer={openPlayer}
              onOpenTournament={openTournament}
            />
          ))}
        {view === "leaderboard" && (
          <LeaderboardView onSelectPlayer={openPlayer} />
        )}
        {view === "profile" && selectedPlayerId !== null && (
          <PlayerProfileView
            userId={selectedPlayerId}
            onBack={() => setView("leaderboard")}
          />
        )}
        {view === "login" && (
          <LoginForm
            initialStudentId={prefillStudentId}
            notice={loginNotice}
            onSuccess={onSignInSuccess}
          />
        )}
        {view === "register" && (
          <RegisterForm onRegistered={onRegistered} />
        )}
        {view === "challenges" && user && (
          <ChallengesView user={user} />
        )}
        {view === "notifications" && user && (
          <NotificationsView
            onChanged={() => {
              void refreshUnreadCount();
            }}
          />
        )}
        {view === "tournaments" && (
          <TournamentsView onOpen={openTournament} />
        )}
        {view === "tournament" && selectedTournamentId !== null && (
          <TournamentDetailView
            tournamentId={selectedTournamentId}
            user={user}
            onBack={() => setView("tournaments")}
          />
        )}
        {view === "supervisor" && user?.role === "supervisor" && (
          <>
            <SupervisorTournamentsView onOpenTournament={openTournament} />
            <AuditLogView />
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 py-6">
        <p className="px-4 text-center text-sm text-slate-500">
          NUIST Pickleball Club · Everyday matches, season rankings, and
          tournaments for NUIST students
        </p>
      </footer>
    </div>
  );
}
