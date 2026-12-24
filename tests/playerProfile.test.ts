import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import type {
  ProfileCategory,
  ProfileMatch,
  PublicProfile,
} from "../src/api.ts";
import type { ProfileViewProps } from "../src/components/Profile.tsx";
import { mergeProfileMatchPage } from "../src/lib/profileHistory.ts";

const vite = await createServer({
  appType: "custom",
  logLevel: "error",
  server: { middlewareMode: true, hmr: { port: 24679 } },
});
const { ProfileView } = (await vite.ssrLoadModule(
  "/src/components/Profile.tsx",
)) as {
  ProfileView: (props: ProfileViewProps) => ReactElement;
};

after(async () => {
  await vite.close();
});

function category(
  overrides: Partial<ProfileCategory> & { category: string },
): ProfileCategory {
  return {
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

function match(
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
    submitted_at: "2026-12-23T17:30:00.000Z",
    void_reason: null,
    players: [
      {
        user_id: 42,
        student_id: "202600000042",
        name: "Abdullah",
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

function profile(overrides: Partial<PublicProfile> = {}): PublicProfile {
  return {
    player: {
      id: 42,
      student_id: "202600000042",
      name: "Abdullah",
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

function baseProps(overrides: Partial<ProfileViewProps> = {}): ProfileViewProps {
  return {
    profile: null,
    loading: false,
    error: null,
    onRetry: () => undefined,
    ...overrides,
  };
}

function render(overrides: Partial<ProfileViewProps> = {}): string {
  return renderToStaticMarkup(createElement(ProfileView, baseProps(overrides)))
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&");
}

test("profile shows complete current-season category stats and tier labels", () => {
  const html = render({
    profile: profile({
      categories: [
        category({ category: "mens_singles" }),
        category({
          category: "mixed_doubles",
          rating: 1480,
          matches: 2,
          wins: 1,
          losses: 1,
          win_rate: 0.5,
          tier: "provisional",
          rank: null,
        }),
      ],
    }),
  });

  assert.match(html, /Abdullah/);
  assert.match(html, /2026–2027 Fall/);
  assert.match(html, /Men's Singles/);
  assert.match(html, /Rank #3/);
  assert.match(html, /1550/);
  assert.match(html, /6 matches/);
  assert.match(html, /4W–2L/);
  assert.match(html, /67%/);
  assert.match(html, /Mixed Doubles/);
  assert.match(html, /Provisional · 2 of 5 matches/);
  assert.match(html, /50%/);
});

test("ranked category with missing rank is not mislabeled provisional", () => {
  const html = render({
    profile: profile({
      categories: [
        category({
          category: "mens_singles",
          matches: 8,
          wins: 5,
          losses: 3,
          win_rate: 0.625,
          tier: "ranked",
          rank: null,
        }),
      ],
    }),
  });

  assert.match(html, /Rank unavailable/);
  assert.doesNotMatch(html, /Provisional/);
});

test("empty current season stays distinct from archived records and empty matches", () => {
  const html = render({
    profile: profile({
      archivedSeasons: [
        {
          season: {
            id: 9,
            label: "2025–2026 Spring",
            starts_on: "2026-03-01",
            ends_on: "2026-08-31",
          },
          categories: [
            {
              category: "mens_singles",
              rating: 1602.2,
              matches: 7,
              wins: 5,
              losses: 2,
              win_rate: 0.7142857,
            },
          ],
        },
      ],
    }),
  });

  assert.match(html, /No rated categories in this season yet\./);
  assert.match(html, /Archived seasons/);
  assert.match(html, /2025–2026 Spring/);
  assert.match(html, /1602/);
  assert.match(html, /7 matches/);
  assert.match(html, /5W–2L/);
  assert.match(html, /71%/);
  assert.match(html, /No finished matches yet\./);
  assert.doesNotMatch(html, /None yet\./);
});

test("match history shows reference, date, score, outcome, void reason, and unclipped names", () => {
  const longName =
    "Abdullah-Bin-Jafor-With-An-Exceptionally-Long-Display-Name";
  const html = render({
    profile: profile({
      player: {
        id: 42,
        student_id: "202600000042",
        name: longName,
        gender: "male",
        role: "player",
      },
      matches: [
        match(55, {
          players: [
            {
              user_id: 42,
              student_id: "202600000042",
              name: longName,
              team: 1,
            },
            {
              user_id: 43,
              student_id: "202600000043",
              name: "Opponent With A Very Long Name",
              team: 2,
            },
          ],
        }),
        match(56, {
          status: "voided",
          won: null,
          winner_team: null,
          submitted_at: null,
          void_reason: "wrong players",
        }),
        match(57, {
          won: false,
          winner_team: 2,
          submitted_at: "2026-12-20T00:00:00.000Z",
        }),
      ],
      trophies: [
        {
          tournamentId: 3,
          tournamentTitle:
            "2026 NUIST Autumn Invitational Tournament With A Long Title",
          category: "mens_doubles",
          placement: "champion",
        },
      ],
    }),
  });

  assert.match(html, /Match #55 · Dec 24, 2026/);
  assert.ok(html.includes(longName));
  assert.ok(html.includes("Opponent With A Very Long Name"));
  assert.match(html, /11–7/);
  assert.match(html, /Won/);
  assert.match(html, /Match #56/);
  assert.match(html, /Voided: wrong players/);
  assert.match(html, /Match #57 · Dec 20, 2026/);
  assert.match(html, /Lost/);
  assert.match(html, /Champion/);
  assert.ok(
    html.includes(
      "2026 NUIST Autumn Invitational Tournament With A Long Title",
    ),
  );
  assert.doesNotMatch(html, /truncate/);
});

test("loading skeleton and error retry state are accessible", () => {
  const loading = render({ loading: true });
  assert.match(loading, /aria-label="Loading profile"/);

  const failed = render({
    error: "Could not load the player profile.",
  });
  assert.match(failed, /role="alert"/);
  assert.match(failed, /Could not load the player profile\./);
  assert.match(failed, /aria-label="Retry profile"/);
  assert.match(failed, />Retry</);
});

test("profile keeps the back action when provided", () => {
  const html = render({
    profile: profile(),
    onBack: () => undefined,
  });
  assert.match(html, /← Leaderboard/);
});

test("mergeProfileMatchPage appends deduped matches and keeps next pagination", () => {
  const current = profile({
    matches: [match(3), match(2)],
    matchPagination: {
      offset: 0,
      limit: 50,
      total: 4,
      hasMore: true,
      nextOffset: 2,
    },
  });
  const next = profile({
    matches: [match(2), match(1)],
    matchPagination: {
      offset: 2,
      limit: 50,
      total: 4,
      hasMore: false,
      nextOffset: null,
    },
  });

  const merged = mergeProfileMatchPage(current, next);
  assert.ok(merged);
  assert.deepEqual(
    merged.matches.map((item) => item.match_id),
    [3, 2, 1],
  );
  assert.deepEqual(merged.matchPagination, next.matchPagination);
});

test("a completed match between pages requires a fresh first page", () => {
  const current = profile({
    matches: [match(3), match(2)],
    matchPagination: { offset: 0, limit: 2, total: 3, hasMore: true, nextOffset: 2 },
  });
  const shifted = profile({
    matches: [match(2), match(1)],
    matchPagination: { offset: 2, limit: 2, total: 4, hasMore: false, nextOffset: null },
  });
  assert.equal(mergeProfileMatchPage(current, shifted), null);
});

test("profile shows match count and Load more when more history exists", () => {
  const html = render({
    profile: profile({
      matches: [match(55)],
      matchPagination: {
        offset: 0,
        limit: 50,
        total: 65,
        hasMore: true,
        nextOffset: 50,
      },
    }),
    onLoadMore: () => undefined,
  });
  assert.match(html, /Showing 1 of 65 matches/);
  assert.match(html, />Load more</);
  assert.doesNotMatch(html, /Retry loading more matches/);
});

test("profile hides Load more when match history is complete", () => {
  const html = render({
    profile: profile({
      matches: [match(55)],
      matchPagination: {
        offset: 0,
        limit: 50,
        total: 1,
        hasMore: false,
        nextOffset: null,
      },
    }),
  });
  assert.match(html, /Showing 1 of 1 matches/);
  assert.doesNotMatch(html, />Load more</);
});

test("profile marks Load more busy while loading another page", () => {
  const html = render({
    profile: profile({
      matches: [match(55)],
      matchPagination: {
        offset: 0,
        limit: 50,
        total: 65,
        hasMore: true,
        nextOffset: 50,
      },
    }),
    loadingMore: true,
    onLoadMore: () => undefined,
  });
  assert.match(html, /<button[^>]*disabled=""[^>]*aria-busy="true"/);
  assert.match(html, />Loading…</);
  assert.doesNotMatch(html, />Load more</);
});

test("profile load-more error keeps history and offers retry", () => {
  const html = render({
    profile: profile({
      matches: [match(55)],
      matchPagination: {
        offset: 0,
        limit: 50,
        total: 65,
        hasMore: true,
        nextOffset: 50,
      },
    }),
    loadMoreError: "Could not load more matches.",
    onLoadMore: () => undefined,
  });
  assert.match(html, /Match #55/);
  assert.match(html, /role="alert"/);
  assert.match(html, /Could not load more matches\./);
  assert.match(html, /aria-label="Retry loading more matches"/);
  assert.match(html, />Retry</);
  assert.doesNotMatch(html, />Load more</);
});
