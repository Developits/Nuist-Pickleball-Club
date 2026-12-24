import assert from "node:assert/strict";
import test from "node:test";
import { onRequestListNotices } from "../functions/lib/notices.ts";
import { onRequestPost as createNoticeHandler } from "../functions/api/supervisor/notices.ts";
import { onRequestPost as deleteNoticeHandler } from "../functions/api/supervisor/notices/delete.ts";
import { onRequestPost as pinNoticeHandler } from "../functions/api/supervisor/notices/pin.ts";
import {
  onRequestDelete as deleteNoticeByIdHandler,
  onRequestPut as updateNoticeHandler,
} from "../functions/api/supervisor/notices/[id].ts";
import { onRequestGet as searchHandler } from "../functions/api/players/search.ts";
import { onRequestGet as teasersHandler } from "../functions/api/public/tournaments.ts";
import { onRequestGet as tournamentsListHandler } from "../functions/api/tournaments.ts";
import { signSessionToken } from "../functions/lib/session.ts";
import { createTestDb, TEST_SECRET, type SeededUser } from "./fakeD1.ts";

type Handler = (ctx: unknown) => Promise<Response>;
type Db = ReturnType<typeof createTestDb>;

async function authed(
  user: SeededUser,
  init: RequestInit & { url?: string } = {},
): Promise<Request> {
  const token = await signSessionToken({ id: user.id, role: user.role }, TEST_SECRET);
  return new Request(init.url ?? "http://localhost/", {
    method: init.method ?? "GET",
    headers: { Cookie: `session=${token}`, ...(init.headers ?? {}) },
    body: init.body,
  });
}

async function call(
  handlerFn: unknown,
  db: Db,
  request: Request,
  params: Record<string, string> = {},
): Promise<Response> {
  const handler = handlerFn as Handler;
  return handler({
    request,
    env: { DB: db.DB, JWT_SECRET: TEST_SECRET },
    params,
  });
}

function jsonPost(user: SeededUser, url: string, body: unknown) {
  return authed(user, {
    url,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function seedUsers(db: Db) {
  return {
    supervisor: db.seedUser({
      studentId: "202600000301",
      name: "Supervisor",
      gender: "female",
      role: "supervisor",
    }),
    alice: db.seedUser({ studentId: "202600000101", name: "Alice Pearce", gender: "female" }),
    bob: db.seedUser({ studentId: "202600000102", name: "Bob Stone", gender: "male" }),
    carol: db.seedUser({
      studentId: "202600000103",
      name: "Carol Banned",
      gender: "female",
      status: "banned",
    }),
    dave: db.seedUser({ studentId: "202600000104", name: "Dave Fourth", gender: "male" }),
  };
}

test("notices: public list pinned-first, supervisor create/pin/delete with audit", async () => {
  const db = createTestDb();
  const users = seedUsers(db);

  const initial = await call(
    onRequestListNotices,
    db,
    new Request("http://localhost/api/notices"),
  );
  assert.deepEqual(await initial.json(), { notices: [] });

  // Player cannot create.
  assert.equal(
    (
      await call(
        createNoticeHandler,
        db,
        await jsonPost(users.alice, "http://localhost/api/supervisor/notices", {
          title: "Hi",
          body: "Nope",
        }),
      )
    ).status,
    403,
  );
  // Blank title rejected.
  assert.equal(
    (
      await call(
        createNoticeHandler,
        db,
        await jsonPost(users.supervisor, "http://localhost/api/supervisor/notices", {
          title: "  ",
          body: "Body",
        }),
      )
    ).status,
    400,
  );

  const create = async (title: string, pinned: boolean) => {
    const response = await call(
      createNoticeHandler,
      db,
      await jsonPost(users.supervisor, "http://localhost/api/supervisor/notices", {
        title,
        body: `${title} body`,
        pinned,
      }),
    );
    assert.equal(response.status, 201);
    return ((await response.json()) as { notice: { id: number } }).notice.id;
  };
  const plainId = await create("Courts closed Sunday", false);
  const pinnedId = await create("New season starts", true);

  const listed = await call(
    onRequestListNotices,
    db,
    new Request("http://localhost/api/notices"),
  );
  const listedBody = (await listed.json()) as {
    notices: { id: number; pinned: boolean }[];
  };
  assert.deepEqual(
    listedBody.notices.map((n) => n.id),
    [pinnedId, plainId],
  );

  // Pin the plain one: both pinned now, newest (pinnedId) still first.
  const pinResp = await call(
    pinNoticeHandler,
    db,
    await jsonPost(users.supervisor, "http://localhost/api/supervisor/notices/pin", {
      id: plainId,
      pinned: true,
    }),
  );
  assert.equal(pinResp.status, 200);

  // Delete the pinned original.
  const del = await call(
    deleteNoticeHandler,
    db,
    await jsonPost(users.supervisor, "http://localhost/api/supervisor/notices/delete", {
      id: pinnedId,
    }),
  );
  assert.equal(del.status, 200);
  const delAgain = await call(
    deleteNoticeHandler,
    db,
    await jsonPost(users.supervisor, "http://localhost/api/supervisor/notices/delete", {
      id: pinnedId,
    }),
  );
  assert.equal(delAgain.status, 404);

  const audits = db.db
    .prepare("SELECT action FROM audit_log WHERE action LIKE 'notice.%' ORDER BY id ASC")
    .all() as unknown as { action: string }[];
  assert.deepEqual(
    audits.map((a) => a.action),
    ["notice.create", "notice.create", "notice.pin", "notice.delete"],
  );
});

test("player search: auth required, name/id matching, banned excluded, wildcard escaped", async () => {
  const db = createTestDb();
  const users = seedUsers(db);

  const guest = await call(
    searchHandler,
    db,
    new Request("http://localhost/api/players/search?q=alice"),
  );
  assert.equal(guest.status, 401);

  const byName = await call(
    searchHandler,
    db,
    await authed(users.bob, { url: "http://localhost/api/players/search?q=alice" }),
  );
  assert.equal(byName.status, 200);
  const byNameBody = (await byName.json()) as {
    players: { student_id: string }[];
  };
  assert.deepEqual(
    byNameBody.players.map((p) => p.student_id),
    [users.alice.student_id],
  );

  const byIdPrefix = await call(
    searchHandler,
    db,
    await authed(users.bob, { url: "http://localhost/api/players/search?q=20260000010" }),
  );
  const byIdBody = (await byIdPrefix.json()) as {
    players: { student_id: string }[];
  };
  assert.ok(byIdBody.players.some((p) => p.student_id === users.alice.student_id));
  assert.ok(!byIdBody.players.some((p) => p.student_id === users.carol.student_id));

  const wildcard = await call(
    searchHandler,
    db,
    await authed(users.bob, {
      url: `http://localhost/api/players/search?q=${encodeURIComponent("%%")}`,
    }),
  );
  assert.deepEqual(await wildcard.json(), { players: [] });

  // Fuzzy: "alcp" is a subsequence of "Alice Pearce" but not a substring.
  const fuzzy = await call(
    searchHandler,
    db,
    await authed(users.bob, { url: "http://localhost/api/players/search?q=alcp" }),
  );
  const fuzzyBody = (await fuzzy.json()) as { players: { student_id: string }[] };
  assert.deepEqual(
    fuzzyBody.players.map((p) => p.student_id),
    [users.alice.student_id],
  );

  const tooShort = await call(
    searchHandler,
    db,
    await authed(users.bob, { url: "http://localhost/api/players/search?q=a" }),
  );
  assert.equal(tooShort.status, 400);
});

function insertTournament(
  db: Db,
  opts: { title: string; status: string; startsOn: string; createdBy: number },
): number {
  const row = db.db
    .prepare(
      "INSERT INTO tournaments (title, starts_on, ends_on, announcement, venue, status, created_by, created_at, updated_at) " +
        "VALUES (?, ?, ?, 'News', '', ?, ?, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z') RETURNING id",
    )
    .get(opts.title, opts.startsOn, opts.startsOn, opts.status, opts.createdBy) as unknown as {
    id: number;
  };
  db.db
    .prepare(
      "INSERT INTO tournament_categories (tournament_id, category, enabled, created_at) VALUES (?, 'mens_singles', 1, '2026-01-01T00:00:00.000Z')",
    )
    .run(row.id);
  return row.id;
}

test("public teasers: upcoming + past with champions, drafts hidden; member list gated", async () => {
  const db = createTestDb();
  const users = seedUsers(db);

  const openId = insertTournament(db, {
    title: "Spring Open",
    status: "registration_open",
    startsOn: "2027-03-10",
    createdBy: users.supervisor.id,
  });
  const pastId = insertTournament(db, {
    title: "Autumn Cup",
    status: "completed",
    startsOn: "2026-10-01",
    createdBy: users.supervisor.id,
  });
  insertTournament(db, {
    title: "Secret Draft",
    status: "draft",
    startsOn: "2027-05-01",
    createdBy: users.supervisor.id,
  });

  const seedFinal = (
    label: string,
    position: number,
    isThird: number,
    winnerTeam: number,
  ) => {
    const fixture = db.db
      .prepare(
        "INSERT INTO fixtures (tournament_id, category, round_no, round_label, position, is_third_place, format, status, winner_team, created_at, updated_at) " +
          "VALUES (?, 'mens_singles', 2, ?, ?, ?, 'best_of_3', 'completed', ?, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z') RETURNING id",
      )
      .get(pastId, label, position, isThird, winnerTeam) as unknown as { id: number };
    return fixture.id;
  };
  const finalId = seedFinal("Final", 1, 0, 1);
  const thirdId = seedFinal("3rd-place match", 1, 1, 1);
  const addPlayers = (fixtureId: number, team1: SeededUser, team2: SeededUser) => {
    db.db
      .prepare(
        "INSERT INTO fixture_participants (fixture_id, user_id, team, created_at) VALUES (?, ?, 1, '2026-01-01T00:00:00.000Z'), (?, ?, 2, '2026-01-01T00:00:00.000Z')",
      )
      .run(fixtureId, team1.id, fixtureId, team2.id);
  };
  addPlayers(finalId, users.alice, users.bob);
  addPlayers(thirdId, users.dave, users.carol);

  const response = await call(
    teasersHandler,
    db,
    new Request("http://localhost/api/public/tournaments"),
  );
  assert.equal(response.status, 200);
  const body = (await response.json()) as {
    upcoming: { id: number; title: string; categories: string[] }[];
    past: {
      id: number;
      champions: { category: string; champion: string; runnerUp: string; thirdPlace: string | null }[];
    }[];
  };
  assert.deepEqual(
    body.upcoming.map((t) => t.id),
    [openId],
  );
  assert.deepEqual(body.upcoming[0].categories, ["mens_singles"]);
  assert.equal(body.past.length, 1);
  assert.equal(body.past[0].id, pastId);
  assert.deepEqual(body.past[0].champions, [
    {
      category: "mens_singles",
      champion: "Alice Pearce",
      runnerUp: "Bob Stone",
      thirdPlace: "Dave Fourth",
    },
  ]);

  // The full member list is gated for guests.
  const guestList = await call(
    tournamentsListHandler,
    db,
    new Request("http://localhost/api/tournaments"),
  );
  assert.equal(guestList.status, 401);
});

test("notices: PUT/DELETE by id enforce supervisor, validation, 404", async () => {
  const db = createTestDb();
  const users = seedUsers(db);
  const createdRes = await call(
    createNoticeHandler,
    db,
    await jsonPost(users.supervisor, "http://localhost/api/supervisor/notices", {
      title: "Old title",
      body: "Old body",
    }),
  );
  assert.equal(createdRes.status, 201);
  const noticeId = ((await createdRes.json()) as { notice: { id: number } }).notice.id;

  const put = async (user: SeededUser, id: number, body: unknown) => {
    const token = await signSessionToken({ id: user.id, role: user.role }, TEST_SECRET);
    return call(
      updateNoticeHandler,
      db,
      new Request("http://localhost/api/supervisor/notices/" + id, {
        method: "PUT",
        headers: { Cookie: `session=${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
      { id: String(id) },
    );
  };

  assert.equal((await put(users.alice, noticeId, { title: "X", body: "Y" })).status, 403);
  assert.equal((await put(users.supervisor, noticeId, { title: "  ", body: "Y" })).status, 400);
  assert.equal((await put(users.supervisor, noticeId, { title: "X", body: "Y", nope: 1 })).status, 400);
  assert.equal((await put(users.supervisor, 9999, { title: "X", body: "Y" })).status, 404);

  const ok = await put(users.supervisor, noticeId, { title: "New title", body: "New body" });
  assert.equal(ok.status, 200);
  const updated = ((await ok.json()) as { notice: { title: string; body: string } }).notice;
  assert.equal(updated.title, "New title");
  assert.equal(updated.body, "New body");

  const del = async (user: SeededUser, id: number) => {
    const token = await signSessionToken({ id: user.id, role: user.role }, TEST_SECRET);
    return call(
      deleteNoticeByIdHandler,
      db,
      new Request("http://localhost/api/supervisor/notices/" + id, {
        method: "DELETE",
        headers: { Cookie: `session=${token}` },
      }),
      { id: String(id) },
    );
  };
  assert.equal((await del(users.alice, noticeId)).status, 403);
  assert.equal((await del(users.supervisor, 9999)).status, 404);
  assert.equal((await del(users.supervisor, noticeId)).status, 200);
  assert.equal((await del(users.supervisor, noticeId)).status, 404);
});

function noticeAuditCount(db: Db, action?: string): number {
  const row = action
    ? (db.db
        .prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = ?")
        .get(action) as { n: number })
    : (db.db
        .prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action LIKE 'notice.%'")
        .get() as { n: number });
  return row.n;
}

async function noticeRequest(
  method: string,
  path: string,
  body?: unknown,
  user?: SeededUser,
): Promise<Request> {
  const cookie = user
    ? `session=${await signSessionToken({ id: user.id, role: user.role }, TEST_SECRET)}`
    : "";
  return new Request(`http://localhost${path}`, {
    method,
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test("notices: blank fields, role gates and missing notices reject without mutation or audit", async () => {
  const db = createTestDb();
  const users = seedUsers(db);

  // Guests receive 401 on every supervisor write.
  assert.equal(
    (await call(
      createNoticeHandler,
      db,
      await noticeRequest("POST", "/api/supervisor/notices", { title: "Hi", body: "Body" }),
    )).status,
    401,
  );
  assert.equal(
    (await call(
      pinNoticeHandler,
      db,
      await noticeRequest("POST", "/api/supervisor/notices/pin", { id: 1, pinned: true }),
    )).status,
    401,
  );
  assert.equal(
    (await call(
      deleteNoticeHandler,
      db,
      await noticeRequest("POST", "/api/supervisor/notices/delete", { id: 1 }),
    )).status,
    401,
  );
  assert.equal(
    (await call(
      updateNoticeHandler,
      db,
      await noticeRequest("PUT", "/api/supervisor/notices/1", { title: "Hi", body: "Body" }),
      { id: "1" },
    )).status,
    401,
  );
  assert.equal(
    (await call(
      deleteNoticeByIdHandler,
      db,
      await noticeRequest("DELETE", "/api/supervisor/notices/1"),
      { id: "1" },
    )).status,
    401,
  );

  // Players receive 403 on every supervisor write.
  assert.equal(
    (await call(
      createNoticeHandler,
      db,
      await noticeRequest("POST", "/api/supervisor/notices", { title: "Hi", body: "Body" }, users.alice),
    )).status,
    403,
  );
  assert.equal(
    (await call(
      pinNoticeHandler,
      db,
      await noticeRequest("POST", "/api/supervisor/notices/pin", { id: 1, pinned: true }, users.alice),
    )).status,
    403,
  );
  assert.equal(
    (await call(
      deleteNoticeHandler,
      db,
      await noticeRequest("POST", "/api/supervisor/notices/delete", { id: 1 }, users.alice),
    )).status,
    403,
  );
  assert.equal(
    (await call(
      updateNoticeHandler,
      db,
      await noticeRequest("PUT", "/api/supervisor/notices/1", { title: "Hi", body: "Body" }, users.alice),
      { id: "1" },
    )).status,
    403,
  );
  assert.equal(
    (await call(
      deleteNoticeByIdHandler,
      db,
      await noticeRequest("DELETE", "/api/supervisor/notices/1", undefined, users.alice),
      { id: "1" },
    )).status,
    403,
  );

  const invalidCreates: unknown[] = [
    { title: "   ", body: "Body" },
    { title: "Title", body: "   " },
    { title: "Title" },
    { title: "Title", body: "Body", pinned: "yes" },
    { title: "Title", body: "Body", extra: true },
  ];
  for (const payload of invalidCreates) {
    assert.equal(
      (await call(
        createNoticeHandler,
        db,
        await noticeRequest("POST", "/api/supervisor/notices", payload, users.supervisor),
      )).status,
      400,
    );
  }
  assert.equal(
    (await call(
      createNoticeHandler,
      db,
      new Request("http://localhost/api/supervisor/notices", {
        method: "POST",
        headers: {
          Cookie: `session=${await signSessionToken(
            { id: users.supervisor.id, role: users.supervisor.role },
            TEST_SECRET,
          )}`,
          "Content-Type": "application/json",
        },
        body: "{",
      }),
    )).status,
    400,
  );

  assert.equal(
    (await db.db.prepare("SELECT COUNT(*) AS n FROM notices").get() as { n: number }).n,
    0,
  );
  assert.equal(noticeAuditCount(db), 0);

  const created = await call(
    createNoticeHandler,
    db,
    await noticeRequest(
      "POST",
      "/api/supervisor/notices",
      { title: "Pinned notice", body: "Original body", pinned: true },
      users.supervisor,
    ),
  );
  assert.equal(created.status, 201);
  const noticeId = ((await created.json()) as { notice: { id: number } }).notice.id;

  for (const payload of [
    { title: "   ", body: "Changed" },
    { title: "Changed", body: "   " },
    { title: "Changed" },
    { title: "Changed", body: "Changed body", nope: 1 },
  ]) {
    assert.equal(
      (await call(
        updateNoticeHandler,
        db,
        await noticeRequest("PUT", `/api/supervisor/notices/${noticeId}`, payload, users.supervisor),
        { id: String(noticeId) },
      )).status,
      400,
    );
  }
  const stored = db.db
    .prepare("SELECT title, body, pinned FROM notices WHERE id = ?")
    .get(noticeId) as { title: string; body: string; pinned: number };
  assert.equal(stored.title, "Pinned notice");
  assert.equal(stored.body, "Original body");
  assert.equal(stored.pinned, 1);

  assert.equal(
    (await call(
      updateNoticeHandler,
      db,
      await noticeRequest("PUT", "/api/supervisor/notices/9999", { title: "X", body: "Y" }, users.supervisor),
      { id: "9999" },
    )).status,
    404,
  );
  assert.equal(
    (await call(
      deleteNoticeByIdHandler,
      db,
      await noticeRequest("DELETE", "/api/supervisor/notices/9999", undefined, users.supervisor),
      { id: "9999" },
    )).status,
    404,
  );
  assert.equal(
    (await call(
      pinNoticeHandler,
      db,
      await noticeRequest("POST", "/api/supervisor/notices/pin", { id: 9999, pinned: true }, users.supervisor),
    )).status,
    404,
  );
  assert.equal(
    (await call(
      deleteNoticeHandler,
      db,
      await noticeRequest("POST", "/api/supervisor/notices/delete", { id: 9999 }, users.supervisor),
    )).status,
    404,
  );
  assert.equal(
    (await call(
      updateNoticeHandler,
      db,
      await noticeRequest("PUT", "/api/supervisor/notices/not-a-number", { title: "X", body: "Y" }, users.supervisor),
      { id: "not-a-number" },
    )).status,
    404,
  );
  assert.equal(
    (await call(
      deleteNoticeByIdHandler,
      db,
      await noticeRequest("DELETE", "/api/supervisor/notices/not-a-number", undefined, users.supervisor),
      { id: "not-a-number" },
    )).status,
    404,
  );

  assert.equal(noticeAuditCount(db, "notice.create"), 1);
  assert.equal(noticeAuditCount(db, "notice.update"), 0);
  assert.equal(noticeAuditCount(db, "notice.delete"), 0);
  assert.equal(noticeAuditCount(db, "notice.pin"), 0);
});

test("notices: edit preserves pin, public list updates and repeated deletes audit once", async () => {
  const db = createTestDb();
  const users = seedUsers(db);

  const create = async (title: string, body: string, pinned: boolean) => {
    const response = await call(
      createNoticeHandler,
      db,
      await noticeRequest(
        "POST",
        "/api/supervisor/notices",
        { title, body, pinned },
        users.supervisor,
      ),
    );
    assert.equal(response.status, 201);
    return ((await response.json()) as { notice: { id: number } }).notice.id;
  };

  const pinnedId = await create("Pinned notice", "Pinned body", true);
  const plainId = await create("Plain notice", "Plain body", false);

  const publicList = async () =>
    (await call(
      onRequestListNotices,
      db,
      new Request("http://localhost/api/notices"),
    ).then((response) => response.json())) as {
      notices: { id: number; title: string; body: string; pinned: boolean }[];
    };

  const initial = await publicList();
  assert.deepEqual(
    initial.notices.map((notice) => [notice.id, notice.pinned]),
    [[pinnedId, true], [plainId, false]],
  );

  const updated = await call(
    updateNoticeHandler,
    db,
    await noticeRequest(
      "PUT",
      `/api/supervisor/notices/${pinnedId}`,
      { title: "Updated pinned", body: "Updated pinned body" },
      users.supervisor,
    ),
    { id: String(pinnedId) },
  );
  assert.equal(updated.status, 200);
  const updatedNotice = ((await updated.json()) as {
    notice: { title: string; body: string; pinned: boolean };
  }).notice;
  assert.equal(updatedNotice.title, "Updated pinned");
  assert.equal(updatedNotice.body, "Updated pinned body");
  assert.equal(updatedNotice.pinned, true);

  const afterUpdate = await publicList();
  assert.deepEqual(
    afterUpdate.notices.map((notice) => [
      notice.id,
      notice.title,
      notice.body,
      notice.pinned,
    ]),
    [
      [pinnedId, "Updated pinned", "Updated pinned body", true],
      [plainId, "Plain notice", "Plain body", false],
    ],
  );
  const updateAudits = db.db
    .prepare("SELECT action FROM audit_log WHERE action LIKE 'notice.%' ORDER BY id ASC")
    .all() as unknown as { action: string }[];
  assert.deepEqual(
    updateAudits.map((row) => row.action),
    ["notice.create", "notice.create", "notice.update"],
  );

  const deleted = await call(
    deleteNoticeByIdHandler,
    db,
    await noticeRequest("DELETE", `/api/supervisor/notices/${pinnedId}`, undefined, users.supervisor),
    { id: String(pinnedId) },
  );
  assert.equal(deleted.status, 200);
  assert.deepEqual(await deleted.json(), { ok: true, removedId: pinnedId });

  const afterDelete = await publicList();
  assert.deepEqual(
    afterDelete.notices.map((notice) => notice.id),
    [plainId],
  );

  assert.equal(
    (await call(
      deleteNoticeByIdHandler,
      db,
      await noticeRequest("DELETE", `/api/supervisor/notices/${pinnedId}`, undefined, users.supervisor),
      { id: String(pinnedId) },
    )).status,
    404,
  );
  assert.equal(
    (await call(
      deleteNoticeHandler,
      db,
      await noticeRequest("POST", "/api/supervisor/notices/delete", { id: pinnedId }, users.supervisor),
    )).status,
    404,
  );
  assert.equal(
    (
      db.db
        .prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'notice.delete' AND target_id = ?")
        .get(pinnedId) as { n: number }
    ).n,
    1,
  );

  const legacyDeleted = await call(
    deleteNoticeHandler,
    db,
    await noticeRequest("POST", "/api/supervisor/notices/delete", { id: plainId }, users.supervisor),
  );
  assert.equal(legacyDeleted.status, 200);
  assert.deepEqual(await legacyDeleted.json(), { ok: true, removedId: plainId });
  assert.deepEqual((await publicList()).notices, []);
  assert.equal(
    (await call(
      deleteNoticeHandler,
      db,
      await noticeRequest("POST", "/api/supervisor/notices/delete", { id: plainId }, users.supervisor),
    )).status,
    404,
  );
  assert.equal(noticeAuditCount(db, "notice.delete"), 2);
});
