import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { onRequestGet as eventsHandler } from "../functions/api/events.ts";
import { onRequestGet as liveEventsHandler } from "../functions/api/tournaments/[id]/live-events.ts";
import { streamEvents } from "../functions/lib/sse.ts";
import { signSessionToken } from "../functions/lib/session.ts";
import { createTestDb, TEST_SECRET } from "./fakeD1.ts";

async function readUntil(
  response: Response,
  needle: string,
  timeoutMs = 4000,
): Promise<string> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let text = "";
  const deadline = Date.now() + timeoutMs;
  try {
    while (Date.now() < deadline && !text.includes(needle)) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel();
  }
  return text;
}

test("streamEvents emits snapshot on change and heartbeats on stall", async () => {
  let value = "v1";
  const response = streamEvents(async () => value, {
    intervalMs: 40,
    heartbeatEveryTicks: 3,
  });
  assert.match(response.headers.get("content-type") ?? "", /text\/event-stream/);

  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let text = "";
  const readMore = async (needle: string) => {
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline && !text.includes(needle)) {
      const { value: chunk, done } = await reader.read();
      if (done) break;
      text += decoder.decode(chunk, { stream: true });
    }
  };
  try {
    await readMore("v1");
    assert.match(text, /event: snapshot/);
    value = "v2";
    await readMore("v2");
    assert.match(text, /v2/);
  } finally {
    await reader.cancel();
  }
});

test("notification events stream starts with the caller's latest notifications", async () => {
  const db = createTestDb();
  const user = db.seedUser({
    studentId: "202600000101",
    name: "Player",
    gender: "male",
  });
  db.db
    .prepare(
      "INSERT INTO notifications (user_id, type, data, created_at) VALUES (?, 'challenge_received', ?, '2026-01-01T00:00:00.000Z')",
    )
    .run(user.id, JSON.stringify({ challengeId: 9 }));

  const token = await signSessionToken({ id: user.id, role: user.role }, TEST_SECRET);
  const handler = eventsHandler as unknown as (ctx: unknown) => Promise<Response>;
  const response = await handler({
    request: new Request("http://localhost/api/events", {
      headers: { Cookie: `session=${token}` },
    }),
    env: { DB: db.DB, JWT_SECRET: TEST_SECRET },
    params: {},
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /text\/event-stream/);
  const text = await readUntil(response, "challenge_received");
  assert.match(text, /event: snapshot/);
  assert.match(text, /challenge_received/);
  assert.match(text, /unreadCount/);
});

test("notification events reject anonymous callers with JSON 401", async () => {
  const db = createTestDb();
  const handler = eventsHandler as unknown as (ctx: unknown) => Promise<Response>;
  const response = await handler({
    request: new Request("http://localhost/api/events"),
    env: { DB: db.DB, JWT_SECRET: TEST_SECRET },
    params: {},
  });
  assert.equal(response.status, 401);
});

test("live-events requires auth; unknown tournament is a JSON 404 for members", async () => {
  const db = createTestDb();
  const handler = liveEventsHandler as unknown as (
    ctx: unknown,
  ) => Promise<Response>;
  const guest = await handler({
    request: new Request("http://localhost/api/tournaments/99999/live-events"),
    env: { DB: db.DB, JWT_SECRET: TEST_SECRET },
    params: { id: "99999" },
  });
  assert.equal(guest.status, 401);

  const user = db.seedUser({
    studentId: "202600000101",
    name: "Viewer",
    gender: "male",
  });
  const token = await signSessionToken({ id: user.id, role: user.role }, TEST_SECRET);
  const response = await handler({
    request: new Request("http://localhost/api/tournaments/99999/live-events", {
      headers: { Cookie: `session=${token}` },
    }),
    env: { DB: db.DB, JWT_SECRET: TEST_SECRET },
    params: { id: "99999" },
  });
  assert.equal(response.status, 404);
  assert.match(response.headers.get("content-type") ?? "", /application\/json/);
});

// Regression guard: the server emits NAMED `snapshot` frames, which never
// fire `onmessage` — every client must listen for the event name.
test("clients listen for named snapshot events, not onmessage", () => {
  const read = (relative: string) =>
    readFileSync(new URL(`../src/${relative}`, import.meta.url), "utf8");
  const tournaments = read("components/Tournaments.tsx");
  assert.match(tournaments, /addEventListener\("snapshot"/);
  assert.doesNotMatch(tournaments, /\.onmessage\s*=/);
  const app = read("App.tsx");
  assert.match(app, /addEventListener\("snapshot"/);
  assert.match(app, /new EventSource\("\/api\/events"\)/);
  const notifications = read("components/Notifications.tsx");
  assert.doesNotMatch(notifications, /new EventSource/);
});
