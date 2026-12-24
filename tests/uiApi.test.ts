import assert from "node:assert/strict";
import test from "node:test";
import {
  ApiError,
  createChallenge,
  fetchCurrentUser,
  getLeaderboard,
  getPublicProfile,
  getRecentResults,
  getSeasons,
  listNotifications,
  loginUser,
  logoutUser,
  registerUser,
  submitScore,
  voidMatch,
} from "../src/api.ts";

interface CapturedCall {
  url: string;
  init: RequestInit;
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function fakeFetch(response: Response) {
  const calls: CapturedCall[] = [];
  const fetchFn = (async (input: unknown, init: RequestInit = {}) => {
    calls.push({ url: String(input), init });
    return response;
  }) as typeof fetch;
  return { fetchFn, calls };
}

const USER = {
  student_id: "202600000099",
  name: "Local Player",
  gender: "female",
  role: "player",
  status: "active",
};

test("registerUser posts JSON same-origin and returns the user", async () => {
  const { fetchFn, calls } = fakeFetch(jsonResponse(201, { user: USER }));
  const user = await registerUser(
    { ...USER, password: "correct-horse-1" },
    fetchFn,
  );
  assert.equal(user.student_id, USER.student_id);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/api/auth/register");
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.credentials, "same-origin");
  const sent = JSON.parse(String(calls[0].init.body)) as Record<string, unknown>;
  assert.equal(sent.password, "correct-horse-1");
  assert.equal(sent.gender, "female");
});

test("registerUser surfaces the server message with its status", async () => {
  const { fetchFn } = fakeFetch(
    jsonResponse(409, {
      error: "conflict",
      message: "student_id is already registered.",
    }),
  );
  await assert.rejects(
    () =>
      registerUser(
        { ...USER, password: "correct-horse-1" },
        fetchFn,
      ),
    (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.status, 409);
      assert.equal(error.message, "student_id is already registered.");
      return true;
    },
  );
});

test("loginUser posts credentials same-origin and returns the user", async () => {
  const { fetchFn, calls } = fakeFetch(jsonResponse(200, { user: USER }));
  const user = await loginUser(
    { student_id: USER.student_id, password: "correct-horse-1" },
    fetchFn,
  );
  assert.equal(user.name, USER.name);
  assert.equal(calls[0].url, "/api/auth/login");
  assert.equal(calls[0].init.credentials, "same-origin");
});

test("fetchCurrentUser maps 401 to null and 200 to the user", async () => {
  const anonymous = fakeFetch(
    jsonResponse(401, { error: "unauthorized", message: "Authentication required." }),
  );
  assert.equal(await fetchCurrentUser(anonymous.fetchFn), null);
  assert.equal(anonymous.calls[0].url, "/api/me");

  const authed = fakeFetch(jsonResponse(200, { user: USER }));
  const user = await fetchCurrentUser(authed.fetchFn);
  assert.equal(user?.student_id, USER.student_id);
});

test("fetchCurrentUser throws ApiError on other failures", async () => {
  const { fetchFn } = fakeFetch(jsonResponse(500, { error: "internal_error" }));
  await assert.rejects(
    () => fetchCurrentUser(fetchFn),
    (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.status, 500);
      assert.equal(error.message, "Could not load your session.");
      return true;
    },
  );
});

test("logoutUser posts to the logout endpoint", async () => {
  const { fetchFn, calls } = fakeFetch(jsonResponse(200, { ok: true }));
  await logoutUser(fetchFn);
  assert.equal(calls[0].url, "/api/auth/logout");
  assert.equal(calls[0].init.method, "POST");
});

async function withStubFetch<T>(
  response: Response,
  run: (calls: CapturedCall[]) => Promise<T>,
): Promise<T> {
  const { fetchFn, calls } = fakeFetch(response);
  const original = globalThis.fetch;
  globalThis.fetch = fetchFn;
  try {
    return await run(calls);
  } finally {
    globalThis.fetch = original;
  }
}

test("Epic 3 client functions hit the right endpoints with same-origin credentials", async () => {
  await withStubFetch(
    jsonResponse(201, { challenge: { id: 3 } }),
    async (calls) => {
      const challenge = await createChallenge({
        format: "singles",
        team1StudentIds: [USER.student_id],
        team2StudentIds: ["202600000102"],
        refereeStudentId: "202600000201",
      });
      assert.equal(challenge.id, 3);
      assert.equal(calls[0].url, "/api/challenges");
      assert.equal(calls[0].init.method, "POST");
      assert.equal(calls[0].init.credentials, "same-origin");
    },
  );

  await withStubFetch(
    jsonResponse(200, { challenge: { id: 3 } }),
    async (calls) => {
      await submitScore(7, { team1Score: 11, team2Score: 7 });
      assert.equal(calls[0].url, "/api/matches/7/score");
      const sent = JSON.parse(String(calls[0].init.body)) as Record<
        string,
        unknown
      >;
      assert.equal(sent.team1Score, 11);
    },
  );

  await withStubFetch(
    jsonResponse(200, { challenge: { id: 3 } }),
    async (calls) => {
      await voidMatch(7, "wrong players");
      assert.equal(calls[0].url, "/api/supervisor/matches/7/void");
    },
  );

  await withStubFetch(
    jsonResponse(200, { notifications: [] }),
    async (calls) => {
      const items = await listNotifications(true);
      assert.deepEqual(items, []);
      assert.equal(calls[0].url, "/api/notifications?unread=1&limit=100");
    },
  );
});

test("Epic 4 client functions build the right public URLs", async () => {
  await withStubFetch(
    jsonResponse(200, { season: { id: 1 }, category: "mens_singles", ranked: [], provisional: [] }),
    async (calls) => {
      await getLeaderboard("mens_singles");
      assert.equal(calls[0].url, "/api/leaderboard?category=mens_singles");
      await getLeaderboard("mixed_doubles", 4);
      assert.equal(
        calls[1].url,
        "/api/leaderboard?category=mixed_doubles&seasonId=4",
      );
    },
  );

  await withStubFetch(
    jsonResponse(200, { profile: { player: { id: 9 } } }),
    async (calls) => {
      const profile = await getPublicProfile(9);
      assert.equal(profile.player.id, 9);
      assert.equal(calls[0].url, "/api/players/9/profile");
    },
  );

  await withStubFetch(
    jsonResponse(200, { profile: { player: { id: 9 } } }),
    async (calls) => {
      await getPublicProfile(9, { offset: 50 });
      assert.equal(calls[0].url, "/api/players/9/profile?offset=50");
    },
  );

  await withStubFetch(
    jsonResponse(200, { results: [] }),
    async (calls) => {
      await getRecentResults(5);
      assert.equal(calls[0].url, "/api/results/recent?limit=5");
    },
  );

  await withStubFetch(
    jsonResponse(200, { seasons: [] }),
    async (calls) => {
      await getSeasons();
      assert.equal(calls[0].url, "/api/seasons");
    },
  );
});
