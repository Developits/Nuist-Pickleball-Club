import assert from "node:assert/strict";
import test from "node:test";
import type {
  Challenge,
  ProfileCategory,
  ProfileMatch,
  TournamentListItem,
} from "../api.ts";
import {
  derivePlayerTasks,
  selectCategoryStats,
  selectRecentResults,
  selectUpcomingEvent,
} from "./playerDashboard.ts";

const USER_ID = 42;

function challenge(overrides: Partial<Challenge> & { id: number }): Challenge {
  return {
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
    referee_accepted: false,
    players: [
      {
        id: USER_ID,
        student_id: "202600000042",
        name: "Player",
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
        accepted: false,
      },
    ],
    expires_at: "2026-12-27T00:00:00.000Z",
    match_id: null,
    match: null,
    created_at: "2026-12-24T00:00:00.000Z",
    ...overrides,
  };
}

function category(
  overrides: Partial<ProfileCategory> = {},
): ProfileCategory {
  return {
    category: "mens_singles",
    rating: 1550.4,
    matches: 6,
    wins: 4,
    losses: 2,
    win_rate: 0.6666667,
    tier: "ranked",
    rank: 3,
    ...overrides,
  };
}

function match(overrides: Partial<ProfileMatch> & { match_id: number }): ProfileMatch {
  return {
    challenge_id: 100 + overrides.match_id,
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
        user_id: USER_ID,
        student_id: "202600000042",
        name: "Player",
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
  status: string,
  startsOn: string,
  endsOn: string,
  categories: TournamentListItem["categories"],
): TournamentListItem {
  return {
    tournament: {
      id,
      title: `Event ${id}`,
      starts_on: startsOn,
      ends_on: endsOn,
      announcement: "",
      venue: "Court 1",
      status,
      courts_count: 3,
      one_game_minutes: 20,
      best_of_3_minutes: 60,
      changeover_minutes: 5,
      max_entries_per_student: null,
    },
    categories,
  };
}

function categorySummary(
  categoryName: string,
  overrides: Partial<TournamentListItem["categories"][number]> = {},
): TournamentListItem["categories"][number] {
  return {
    category: categoryName,
    enabled: true,
    entry_cap: null,
    registration_deadline: null,
    entry_count: 0,
    registration_status: "open",
    ...overrides,
  };
}

test("player tasks put referee duties before invitations and ignore inactive challenges", () => {
  const challenges: Challenge[] = [
    challenge({
      id: 5,
      status: "pending",
      referee_accepted: true,
      players: [
        {
          id: USER_ID,
          student_id: "202600000042",
          name: "Player",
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
    }),
    challenge({
      id: 4,
      status: "pending",
      referee: {
        id: USER_ID,
        student_id: "202600000042",
        name: "Player",
        gender: "male",
      },
      referee_accepted: false,
    }),
    challenge({
      id: 3,
      status: "accepted",
      referee: {
        id: USER_ID,
        student_id: "202600000042",
        name: "Player",
        gender: "male",
      },
      referee_accepted: true,
    }),
    challenge({
      id: 2,
      status: "started",
      referee: {
        id: USER_ID,
        student_id: "202600000042",
        name: "Player",
        gender: "male",
      },
      referee_accepted: true,
    }),
    challenge({
      id: 1,
      status: "completed",
      referee: {
        id: USER_ID,
        student_id: "202600000042",
        name: "Player",
        gender: "male",
      },
      referee_accepted: true,
    }),
    challenge({ id: 6, status: "declined" }),
    challenge({ id: 7, status: "expired" }),
  ];

  assert.deepEqual(
    derivePlayerTasks(challenges, USER_ID).map(({ kind, priority, challenge: c }) => [
      c.id,
      kind,
      priority,
    ]),
    [
      [2, "resume-scoring", 0],
      [3, "start-match", 1],
      [4, "referee-invitation", 2],
      [5, "player-invitation", 3],
    ],
  );
});

test("player tasks omit challenges that are waiting on someone else", () => {
  const challenges: Challenge[] = [
    challenge({
      id: 1,
      status: "pending",
      referee_accepted: true,
      players: [
        {
          id: USER_ID,
          student_id: "202600000042",
          name: "Player",
          gender: "male",
          team: 1,
          accepted: true,
        },
        {
          id: 43,
          student_id: "202600000043",
          name: "Opponent",
          gender: "male",
          team: 2,
          accepted: false,
        },
      ],
    }),
    challenge({
      id: 2,
      status: "pending",
      referee: {
        id: USER_ID,
        student_id: "202600000042",
        name: "Player",
        gender: "male",
      },
      referee_accepted: true,
      players: [
        {
          id: 44,
          student_id: "202600000044",
          name: "Other",
          gender: "male",
          team: 1,
          accepted: false,
        },
        {
          id: 45,
          student_id: "202600000045",
          name: "Other opponent",
          gender: "male",
          team: 2,
          accepted: false,
        },
      ],
    }),
    challenge({ id: 3, status: "accepted" }),
    challenge({
      id: 4,
      status: "started",
      referee: {
        id: 91,
        student_id: "202600000091",
        name: "Other referee",
        gender: "male",
      },
      referee_accepted: true,
    }),
  ];

  assert.deepEqual(derivePlayerTasks(challenges, USER_ID), []);
});

test("player tasks emit one task per challenge and break ties by challenge id", () => {
  const overlappingRoles = challenge({
    id: 8,
    status: "pending",
    referee: {
      id: USER_ID,
      student_id: "202600000042",
      name: "Player",
      gender: "male",
    },
    referee_accepted: false,
    players: [
      {
        id: USER_ID,
        student_id: "202600000042",
        name: "Player",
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
        accepted: false,
      },
    ],
  });
  const laterAccepted = challenge({
    id: 9,
    status: "accepted",
    referee: {
      id: USER_ID,
      student_id: "202600000042",
      name: "Player",
      gender: "male",
    },
    referee_accepted: true,
  });
  const earlierAccepted = challenge({
    id: 3,
    status: "accepted",
    referee: {
      id: USER_ID,
      student_id: "202600000042",
      name: "Player",
      gender: "male",
    },
    referee_accepted: true,
  });

  const tasks = derivePlayerTasks(
    [overlappingRoles, laterAccepted, earlierAccepted],
    USER_ID,
  );

  assert.deepEqual(
    tasks.map(({ kind, challenge: c }) => [c.id, kind]),
    [
      [3, "start-match"],
      [9, "start-match"],
      [8, "referee-invitation"],
    ],
  );
});

test("category selection returns only the selected category with a safe default", () => {
  const first = category();
  const second = category({
    category: "mixed_doubles",
    rating: 1480,
    matches: 2,
    wins: 1,
    losses: 1,
    win_rate: 0.5,
    tier: "provisional",
    rank: null,
  });

  assert.equal(selectCategoryStats([first, second], "mixed_doubles"), second);
  assert.equal(selectCategoryStats([first, second], null), first);
  assert.equal(selectCategoryStats([first, second], "womens_singles"), first);
  assert.equal(selectCategoryStats([], "mens_singles"), null);
});

test("recent results keep only completed outcomes in supplied order up to the limit", () => {
  const matches: ProfileMatch[] = [
    match({ match_id: 1, won: true }),
    match({ match_id: 2, status: "voided", won: null, winner_team: null }),
    match({ match_id: 3, won: false, winner_team: 2 }),
    match({ match_id: 4, won: null, winner_team: null }),
    match({ match_id: 5, won: true }),
    match({ match_id: 6, won: false, winner_team: 2 }),
    match({ match_id: 7, won: true }),
    match({ match_id: 8, won: true }),
  ];
  const originalIds = matches.map((m) => m.match_id);

  assert.deepEqual(
    selectRecentResults(matches).map((m) => m.match_id),
    [1, 3, 5, 6, 7],
  );
  assert.deepEqual(
    selectRecentResults(matches, 2).map((m) => m.match_id),
    [1, 3],
  );
  assert.deepEqual(
    selectRecentResults(matches, 10).map((m) => m.match_id),
    [1, 3, 5, 6, 7, 8],
  );
  assert.deepEqual(selectRecentResults(matches, 0), []);
  assert.deepEqual(matches.map((m) => m.match_id), originalIds);
});

test("recent results reject invalid limits", () => {
  const matches = [match({ match_id: 1 })];
  for (const limit of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => selectRecentResults(matches, limit), /limit/i);
  }
});

test("upcoming event uses Shanghai date, relevance, start date, and id order", () => {
  const now = new Date("2026-12-23T16:30:00.000Z"); // Dec 24, 00:30 in Shanghai
  const tournaments: TournamentListItem[] = [
    tournament(1, "completed", "2026-12-26", "2026-12-27", [
      categorySummary("mens_singles"),
    ]),
    tournament(2, "registration_open", "2026-12-25", "2026-12-26", [
      categorySummary("womens_singles"),
      categorySummary("mixed_doubles", { enabled: false }),
    ]),
    tournament(3, "published", "2026-12-26", "2026-12-27", [
      categorySummary("mens_doubles", { registration_status: "closed" }),
    ]),
    tournament(4, "registration_open", "2026-12-24", "2026-12-24", [
      categorySummary("mixed_doubles"),
    ]),
    tournament(5, "registration_open", "2026-12-20", "2026-12-23", [
      categorySummary("mens_singles"),
    ]),
    tournament(6, "closed", "2026-12-24", "2026-12-25", [
      categorySummary("mens_singles"),
    ]),
    tournament(7, "registration_open", "2026-12-24", "2026-12-25", [
      categorySummary("womens_singles"),
    ]),
    tournament(8, "live", "2026-12-26", "2026-12-27", [
      categorySummary("mens_singles"),
    ]),
    tournament(10, "registration_open", "2026-12-23", "2026-12-24", [
      categorySummary("mixed_doubles", { enabled: false }),
    ]),
    tournament(11, "registration_open", "2026-12-23", "2026-12-24", [
      categorySummary("womens_singles"),
    ]),
    tournament(12, "completed", "2026-12-23", "2026-12-24", [
      categorySummary("mixed_doubles"),
    ]),
  ];

  assert.equal(selectUpcomingEvent(tournaments, "male", now)?.tournament.id, 4);
  assert.equal(selectUpcomingEvent(tournaments, "female", now)?.tournament.id, 11);
});

test("upcoming event prefers earlier start then lower id and returns null when none qualify", () => {
  const now = new Date("2026-12-24T04:00:00.000Z");
  const earlier: TournamentListItem[] = [
    tournament(9, "registration_open", "2026-12-26", "2026-12-27", [
      categorySummary("mens_singles"),
    ]),
    tournament(3, "published", "2026-12-26", "2026-12-27", [
      categorySummary("mens_singles"),
    ]),
    tournament(5, "registration_open", "2026-12-28", "2026-12-29", [
      categorySummary("mens_singles"),
    ]),
  ];

  assert.equal(selectUpcomingEvent(earlier, "male", now)?.tournament.id, 3);

  const none: TournamentListItem[] = [
    tournament(1, "completed", "2026-12-26", "2026-12-27", [
      categorySummary("mens_singles"),
    ]),
    tournament(2, "registration_open", "2026-12-26", "2026-12-27", [
      categorySummary("womens_singles"),
    ]),
    tournament(3, "registration_open", "2026-12-20", "2026-12-23", [
      categorySummary("mens_singles"),
    ]),
  ];

  assert.equal(selectUpcomingEvent(none, "male", now), null);
  assert.equal(selectUpcomingEvent(earlier, "unknown", now), null);
});
