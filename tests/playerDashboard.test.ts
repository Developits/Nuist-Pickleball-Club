import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import type {
  Challenge,
  ProfileMatch,
  PublicProfile,
  PublicUser,
  TournamentListItem,
} from "../src/api.ts";
import type { PlayerHomeViewProps } from "../src/components/PlayerHome.tsx";

const vite = await createServer({
  appType: "custom",
  logLevel: "error",
  server: { middlewareMode: true },
});
const { PlayerHomeView } = (await vite.ssrLoadModule(
  "/src/components/PlayerHome.tsx",
)) as {
  PlayerHomeView: (props: PlayerHomeViewProps) => ReactElement;
};

after(async () => {
  await vite.close();
});

const NOW = new Date("2026-12-24T04:00:00.000Z");
const USER: PublicUser = {
  id: 42,
  student_id: "202600000042",
  name: "Abdullah",
  gender: "male",
  role: "player",
  status: "active",
};

function challenge(
  id: number,
  overrides: Partial<Challenge> = {},
): Challenge {
  return {
    id,
    format: "singles",
    category: "mens_singles",
    status: "pending",
    created_by: 7,
    referee: {
      id: 90,
      student_id: "202600000090",
      name: "Referee",
      gender: "male",
    },
    referee_accepted: true,
    players: [
      {
        id: USER.id!,
        student_id: USER.student_id,
        name: USER.name,
        gender: "male",
        team: 1,
        accepted: false,
      },
      {
        id: 43,
        student_id: "202600000043",
        name: "Opponent",
        gender: "male",
        team: 2,
        accepted: true,
      },
    ],
    expires_at: "2026-12-27T00:00:00.000Z",
    match_id: null,
    match: null,
    created_at: "2026-12-24T00:00:00.000Z",
    ...overrides,
  };
}

function profile(
  overrides: Partial<PublicProfile> = {},
): PublicProfile {
  return {
    player: {
      id: USER.id!,
      student_id: USER.student_id,
      name: USER.name,
      gender: "male",
      role: "player",
    },
    currentSeason: {
      id: 1,
      label: "2026–2027 Fall",
      starts_on: "2026-09-01",
      ends_on: "2027-02-28",
    },
    categories: [],
    archivedSeasons: [],
    matches: [],
    matchPagination: { offset: 0, limit: 50, total: 0, hasMore: false, nextOffset: null },
    trophies: [],
    ...overrides,
  };
}

function result(
  matchId: number,
  overrides: Partial<ProfileMatch> = {},
): ProfileMatch {
  return {
    match_id: matchId,
    challenge_id: 1000 + matchId,
    category: "mens_singles",
    status: "completed",
    team: 1,
    won: true,
    team1_score: 11,
    team2_score: 7,
    winner_team: 1,
    submitted_at: "2026-12-24T00:00:00.000Z",
    void_reason: null,
    players: [
      {
        user_id: USER.id!,
        student_id: USER.student_id,
        name: USER.name,
        team: 1,
      },
      {
        user_id: 43,
        student_id: "202600000043",
        name: "Opponent",
        team: 2,
      },
    ],
    ...overrides,
  };
}

function tournament(
  id: number,
  overrides: Partial<TournamentListItem["tournament"]> = {},
): TournamentListItem {
  return {
    tournament: {
      id,
      title: "Winter Open",
      starts_on: "2026-12-26",
      ends_on: "2026-12-27",
      announcement: "",
      venue: "NUIST Courts",
      status: "registration_open",
      courts_count: 3,
      one_game_minutes: 20,
      best_of_3_minutes: 60,
      changeover_minutes: 5,
      max_entries_per_student: null,
      ...overrides,
    },
    categories: [
      {
        category: "mens_singles",
        enabled: true,
        entry_cap: null,
        registration_deadline: null,
        entry_count: 0,
        registration_status: "open",
      },
    ],
  };
}

function baseProps(
  overrides: Partial<PlayerHomeViewProps> = {},
): PlayerHomeViewProps {
  return {
    user: USER,
    challenges: { status: "ready", data: [], error: null },
    profile: { status: "ready", data: profile(), error: null },
    tournaments: { status: "ready", data: [], error: null },
    selectedCategory: null,
    onSelectCategory: () => undefined,
    busyId: null,
    actionError: null,
    onAccept: () => undefined,
    onDecline: () => undefined,
    onStart: () => undefined,
    onResumeScoring: () => undefined,
    onOpenChallenge: () => undefined,
    onOpenTournament: () => undefined,
    onRetryChallenges: () => undefined,
    onRetryProfile: () => undefined,
    onRetryTournaments: () => undefined,
    now: NOW,
    ...overrides,
  };
}

function render(overrides: Partial<PlayerHomeViewProps> = {}): string {
  return renderToStaticMarkup(createElement(PlayerHomeView, baseProps(overrides)))
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&");
}

test("new member sees first-match guidance and New challenge without empty stats", () => {
  const html = render();

  assert.match(html, /New challenge/);
  assert.match(html, /Start with your first match/);
  assert.doesNotMatch(html, /Rank #/);
  assert.doesNotMatch(html, /Provisional/);
  assert.doesNotMatch(html, /Recent results/);
  assert.doesNotMatch(html, /None\./);
});

test("invited player gets one priority invitation with inviter and Accept/Decline", () => {
  const invitation = challenge(15, {
    created_by: 43,
    players: [
      {
        id: 43,
        student_id: "202600000043",
        name: "Amina Creator",
        gender: "male",
        team: 1,
        accepted: true,
      },
      {
        id: USER.id!,
        student_id: USER.student_id,
        name: USER.name,
        gender: "male",
        team: 2,
        accepted: false,
      },
    ],
  });
  const html = render({
    challenges: { status: "ready", data: [invitation], error: null },
  });

  assert.match(html, /Review invitation/);
  assert.match(html, /Invited by Amina Creator/);
  assert.match(html, /Amina Creator vs Abdullah/);
  assert.match(html, /Accept/);
  assert.match(html, /Decline/);
  assert.match(html, /Challenge #15/);
  assert.doesNotMatch(html, /New challenge/);
  assert.match(html, /min-h-11/);
});

test("active referee sees Resume scoring before Start match and invitations", () => {
  const started = challenge(11, {
    status: "started",
    referee: {
      id: USER.id!,
      student_id: USER.student_id,
      name: USER.name,
      gender: "male",
    },
    match_id: 77,
  });
  const readyToStart = challenge(10, {
    status: "accepted",
    referee: {
      id: USER.id!,
      student_id: USER.student_id,
      name: USER.name,
      gender: "male",
    },
  });
  const invited = challenge(9);
  const html = render({
    challenges: {
      status: "ready",
      data: [invited, readyToStart, started],
      error: null,
    },
  });

  const resumeIndex = html.indexOf("Resume scoring");
  const startIndex = html.indexOf("Start match");
  const invitationIndex = html.indexOf("Review invitation");

  assert.ok(resumeIndex >= 0);
  assert.ok(startIndex > resumeIndex);
  assert.ok(invitationIndex > startIndex);
  assert.match(html, /Also waiting/);
  assert.doesNotMatch(html, />LIVE</);
});

test("selected category stats stay isolated and provisional shows no numeric rank", () => {
  const current = profile({
    categories: [
      {
        category: "mens_singles",
        rating: 1550.4,
        matches: 6,
        wins: 4,
        losses: 2,
        win_rate: 0.6666667,
        tier: "ranked",
        rank: 3,
      },
      {
        category: "mixed_doubles",
        rating: 1480.2,
        matches: 2,
        wins: 1,
        losses: 1,
        win_rate: 0.5,
        tier: "provisional",
        rank: null,
      },
    ],
  });

  const mixed = render({
    profile: { status: "ready", data: current, error: null },
    selectedCategory: "mixed_doubles",
  });

  assert.match(mixed, /Mixed Doubles statistics/);
  assert.match(mixed, /Provisional · 2 of 5 matches/);
  assert.match(mixed, /50%/);
  assert.doesNotMatch(mixed, /Rank #3/);
  assert.doesNotMatch(mixed, /Men's Singles statistics/);

  const singles = render({
    profile: { status: "ready", data: current, error: null },
    selectedCategory: "mens_singles",
  });

  assert.match(singles, /Men's Singles statistics/);
  assert.match(singles, /Rank #3/);
  assert.match(singles, /67%/);
  assert.doesNotMatch(singles, /Provisional/);
});

test("ranked category with missing rank is not mislabeled provisional", () => {
  const html = render({
    profile: {
      status: "ready",
      data: profile({
        categories: [
          {
            category: "mens_singles",
            rating: 1550,
            matches: 8,
            wins: 5,
            losses: 3,
            win_rate: 0.625,
            tier: "ranked",
            rank: null,
          },
        ],
      }),
      error: null,
    },
  });

  assert.match(html, /Rank unavailable/);
  assert.doesNotMatch(html, /Provisional/);
});

test("recent results show five completed matches, preserve order, and keep full long names", () => {
  const longName = "Abdullah-Bin-Jafor-With-An-Exceptionally-Long-Display-Name";
  const html = render({
    profile: {
      status: "ready",
      data: profile({
        categories: [
          {
            category: "mens_singles",
            rating: 1550,
            matches: 8,
            wins: 5,
            losses: 3,
            win_rate: 0.625,
            tier: "ranked",
            rank: 1,
          },
        ],
        matches: [
          result(101, {
            players: [
              {
                user_id: USER.id!,
                student_id: USER.student_id,
                name: longName,
                team: 1,
              },
              {
                user_id: 43,
                student_id: "202600000043",
                name: "Opponent",
                team: 2,
              },
            ],
          }),
          result(107, { status: "voided", won: null }),
          result(102, { won: false, winner_team: 2 }),
          result(103),
          result(104),
          result(105),
          result(106),
        ],
      }),
      error: null,
    },
  });

  assert.ok(html.includes(longName));
  assert.equal((html.match(/data-match-id=/g) ?? []).length, 5);
  for (const id of [101, 102, 103, 104, 105]) {
    assert.ok(html.includes(`data-match-id="${id}"`));
  }
  assert.doesNotMatch(html, /data-match-id="106"/);
  assert.doesNotMatch(html, /data-match-id="107"/);
  assert.match(html, /Recent results/);
  assert.match(html, /Won/);
  assert.match(html, /Lost/);
});

test("failed sections stay independent and expose named retry actions", () => {
  const returning = profile({
    categories: [
      {
        category: "mens_singles",
        rating: 1550,
        matches: 6,
        wins: 4,
        losses: 2,
        win_rate: 0.6666667,
        tier: "ranked",
        rank: 2,
      },
    ],
  });
  const html = render({
    challenges: {
      status: "error",
      data: [],
      error: "Could not load your matches.",
    },
    profile: { status: "ready", data: returning, error: null },
    tournaments: {
      status: "error",
      data: [],
      error: "Could not load upcoming events.",
    },
  });

  assert.match(html, /Could not load your matches\./);
  assert.match(html, /Could not load upcoming events\./);
  assert.match(html, /aria-label="Retry matches"/);
  assert.match(html, /aria-label="Retry events"/);
  assert.match(html, /Men's Singles statistics/);
  assert.match(html, /Rank #2/);
  assert.match(html, /role="alert"/);
});

test("upcoming event appears only when relevant data exists", () => {
  const withEvent = render({
    tournaments: {
      status: "ready",
      data: [tournament(21)],
      error: null,
    },
  });

  assert.match(withEvent, /Upcoming event/);
  assert.match(withEvent, /Winter Open/);
  assert.match(withEvent, /NUIST Courts/);
  assert.match(withEvent, /Registration open/);
  assert.match(withEvent, /View event/);

  const empty = render();
  assert.doesNotMatch(empty, /Upcoming event/);
});

test("empty season is distinct from a brand-new member", () => {
  const html = render({
    profile: {
      status: "ready",
      data: profile({ matches: [result(301)] }),
      error: null,
    },
  });

  assert.match(html, /No rated categories in this season yet\./);
  assert.match(html, /Recent results/);
  assert.doesNotMatch(html, /Start with your first match/);
});
