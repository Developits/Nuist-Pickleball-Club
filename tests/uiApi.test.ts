import assert from "node:assert/strict";
import test from "node:test";
import {
  ApiError,
  fetchCurrentUser,
  loginUser,
  logoutUser,
  registerUser,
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
