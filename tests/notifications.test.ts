import assert from "node:assert/strict";
import test from "node:test";
import { onRequestGet as listHandler } from "../functions/api/notifications.ts";
import { onRequestPost as readHandler } from "../functions/api/notifications/read.ts";
import { createNotifications } from "../functions/lib/notifications.ts";
import { signSessionToken } from "../functions/lib/session.ts";
import { createTestDb, TEST_SECRET, type SeededUser } from "./fakeD1.ts";

type Handler = (ctx: unknown) => Promise<Response>;

async function authed(
  user: SeededUser,
  init: RequestInit & { url?: string } = {},
): Promise<Request> {
  const token = await signSessionToken({ id: user.id, role: user.role }, TEST_SECRET);
  return new Request(init.url ?? "http://localhost/api/notifications", {
    method: init.method ?? "GET",
    headers: { Cookie: `session=${token}`, ...(init.headers ?? {}) },
    body: init.body,
  });
}

async function call(
  handlerFn: unknown,
  db: ReturnType<typeof createTestDb>,
  request: Request,
): Promise<Response> {
  const handler = handlerFn as Handler;
  return handler({
    request,
    env: { DB: db.DB, JWT_SECRET: TEST_SECRET },
    params: {},
  });
}

test("createNotifications dedupes recipients in one batch", async () => {
  const db = createTestDb();
  const a = db.seedUser({ studentId: "202600000101", name: "A", gender: "male" });
  await createNotifications({ DB: db.DB }, [a.id, a.id], "challenge_received", {
    challengeId: 9,
  });
  const rows = db.db
    .prepare("SELECT COUNT(*) AS n FROM notifications")
    .get() as unknown as { n: number };
  assert.equal(rows.n, 1);
});

test("list returns only own notifications newest-first, unread filter works", async () => {
  const db = createTestDb();
  const a = db.seedUser({ studentId: "202600000101", name: "A", gender: "male" });
  const b = db.seedUser({ studentId: "202600000102", name: "B", gender: "female" });
  await createNotifications({ DB: db.DB }, [a.id], "challenge_received", { challengeId: 1 });
  await createNotifications({ DB: db.DB }, [a.id], "challenge_accepted", { challengeId: 1 });
  await createNotifications({ DB: db.DB }, [b.id], "challenge_received", { challengeId: 2 });

  const response = await call(listHandler, db, await authed(a));
  assert.equal(response.status, 200);
  const body = (await response.json()) as {
    notifications: { id: number; type: string; data: { challengeId: number } }[];
  };
  assert.equal(body.notifications.length, 2);
  assert.equal(body.notifications[0].type, "challenge_accepted");
  assert.equal(body.notifications[0].data.challengeId, 1);

  const unread = await call(
    listHandler,
    db,
    await authed(a, { url: "http://localhost/api/notifications?unread=1" }),
  );
  const unreadBody = (await unread.json()) as { notifications: unknown[] };
  assert.equal(unreadBody.notifications.length, 2);
});

test("mark read: single id, all, cross-user isolation, validation", async () => {
  const db = createTestDb();
  const a = db.seedUser({ studentId: "202600000101", name: "A", gender: "male" });
  const b = db.seedUser({ studentId: "202600000102", name: "B", gender: "female" });
  await createNotifications({ DB: db.DB }, [a.id], "challenge_received", { challengeId: 1 });
  await createNotifications({ DB: db.DB }, [a.id], "challenge_accepted", { challengeId: 1 });
  await createNotifications({ DB: db.DB }, [b.id], "challenge_received", { challengeId: 2 });

  const all = (
    await call(listHandler, db, await authed(a))
  ).clone() as Response;
  const listBody = (await all.json()) as { notifications: { id: number }[] };
  const firstId = listBody.notifications[0].id;
  const bNotification = db.db
    .prepare("SELECT id FROM notifications WHERE user_id = ?")
    .get(b.id) as unknown as { id: number };

  const post = async (user: SeededUser, body: unknown) =>
    call(
      readHandler,
      db,
      await authed(user, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );

  // Mark one of A's read.
  const one = await post(a, { id: firstId });
  assert.equal(one.status, 200);
  assert.deepEqual(await one.json(), { updated: 1 });

  // A cannot mark B's notification.
  const cross = await post(a, { id: bNotification.id });
  assert.deepEqual(await cross.json(), { updated: 0 });

  // Both/neither is a validation error.
  assert.equal((await post(a, { id: firstId, all: true })).status, 400);
  assert.equal((await post(a, {})).status, 400);

  // Mark all remaining of A's.
  const rest = await post(a, { all: true });
  assert.deepEqual(await rest.json(), { updated: 1 });

  const unreadAfter = await call(
    listHandler,
    db,
    await authed(a, { url: "http://localhost/api/notifications?unread=1" }),
  );
  const unreadBody = (await unreadAfter.json()) as { notifications: unknown[] };
  assert.equal(unreadBody.notifications.length, 0);

  // Anonymous is rejected.
  const anon = await call(
    readHandler,
    db,
    new Request("http://localhost/api/notifications/read", {
      method: "POST",
      body: JSON.stringify({ all: true }),
    }),
  );
  assert.equal(anon.status, 401);
});
