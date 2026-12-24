import assert from "node:assert/strict";
import test from "node:test";
import { onRequestPost as acceptHandler } from "../functions/api/challenges/[id]/accept.ts";
import { onRequestPost as declineHandler } from "../functions/api/challenges/[id]/decline.ts";
import {
  onRequestGet as detailHandler,
  onRequestPut as putHandler,
  onRequestDelete as deleteHandler,
} from "../functions/api/challenges/[id].ts";
import { onRequestPost as startHandler } from "../functions/api/challenges/[id]/start.ts";
import {
  onRequestPost as createHandler,
  onRequestGet as listHandler,
} from "../functions/api/challenges.ts";
import { signSessionToken } from "../functions/lib/session.ts";
import { createTestDb, TEST_SECRET, type SeededUser } from "./fakeD1.ts";

type Handler = (ctx: unknown) => Promise<Response>;

const sid = (n: number) => `2026${String(n).padStart(8, "0")}`;

async function authed(
  user: SeededUser,
  init: RequestInit & { url?: string } = {},
): Promise<Request> {
  const token = await signSessionToken({ id: user.id, role: user.role }, TEST_SECRET);
  return new Request(init.url ?? "http://localhost/api/challenges", {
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
  return handler({ request, env: { DB: db.DB, JWT_SECRET: TEST_SECRET }, params: {} });
}

async function callWithId(
  handlerFn: unknown,
  db: ReturnType<typeof createTestDb>,
  request: Request,
  id: number,
): Promise<Response> {
  const handler = handlerFn as Handler;
  return handler({
    request,
    env: { DB: db.DB, JWT_SECRET: TEST_SECRET },
    params: { id: String(id) },
  });
}

function seedPlayers(db: ReturnType<typeof createTestDb>) {
  return {
    creator: db.seedUser({ studentId: sid(101), name: "Creator", gender: "male" }),
    partner: db.seedUser({ studentId: sid(102), name: "Partner", gender: "male" }),
    opp1: db.seedUser({ studentId: sid(103), name: "Opponent One", gender: "male" }),
    opp2: db.seedUser({ studentId: sid(104), name: "Opponent Two", gender: "male" }),
    referee: db.seedUser({ studentId: sid(201), name: "Referee", gender: "female" }),
    outsider: db.seedUser({ studentId: sid(105), name: "Outsider", gender: "female" }),
  };
}

function doublesBody(players: ReturnType<typeof seedPlayers>) {
  return {
    format: "doubles",
    team1StudentIds: [players.creator.student_id, players.partner.student_id],
    team2StudentIds: [players.opp1.student_id, players.opp2.student_id],
    refereeStudentId: players.referee.student_id,
  };
}

async function createDoubles(
  db: ReturnType<typeof createTestDb>,
  players: ReturnType<typeof seedPlayers>,
) {
  const response = await call(
    createHandler,
    db,
    await authed(players.creator, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(doublesBody(players)),
    }),
  );
  assert.equal(response.status, 201);
  const body = (await response.json()) as {
    challenge: {
      id: number;
      category: string;
      status: string;
      players: { id: number; accepted: boolean }[];
      referee_accepted: boolean;
    };
  };
  return body.challenge;
}

function notificationsFor(db: ReturnType<typeof createTestDb>, userId: number) {
  return db.db
    .prepare(
      "SELECT type, data FROM notifications WHERE user_id = ? ORDER BY id ASC",
    )
    .all(userId) as unknown as { type: string; data: string }[];
}

test("create with explicit category: matching accepted, mismatched rejected", async () => {
  const db = createTestDb();
  const players = seedPlayers(db);

  const matching = await call(
    createHandler,
    db,
    await authed(players.creator, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...doublesBody(players), category: "mens_doubles" }),
    }),
  );
  assert.equal(matching.status, 201);

  const mismatched = await call(
    createHandler,
    db,
    await authed(players.creator, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...doublesBody(players), category: "womens_doubles" }),
    }),
  );
  assert.equal(mismatched.status, 400);
  assert.match(
    ((await mismatched.json()) as { message: string }).message,
    /not Women's Doubles/,
  );
});

test("list: status groups, cursor paging, counts", async () => {
  const db = createTestDb();
  const players = seedPlayers(db);
  const ids: number[] = [];
  for (let i = 0; i < 3; i += 1) {
    ids.push((await createDoubles(db, players)).id);
  }

  // A completed challenge inserted directly (terminal group).
  const completedId = (
    db.db
      .prepare(
        "INSERT INTO challenges (format, category, status, created_by, referee_id, expires_at, created_at, updated_at) " +
          "VALUES ('doubles', 'mens_doubles', 'completed', ?, ?, '2026-01-02T00:00:00.000Z', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z') RETURNING id",
      )
      .get(players.creator.id, players.referee.id) as unknown as { id: number }
  ).id;
  db.db
    .prepare(
      "INSERT INTO challenge_participants (challenge_id, user_id, team, accepted_at) VALUES (?, ?, 1, '2026-01-01T00:00:00.000Z')",
    )
    .run(completedId, players.creator.id);

  type ListBody = {
    challenges: { id: number }[];
    hasMore: boolean;
    counts: { active: number; completed: number };
  };
  const list = async (qs: string) =>
    (await (
      await call(listHandler, db, await authed(players.creator, { url: `http://localhost/api/challenges${qs}` }))
    ).json()) as ListBody;

  // Default = active only, newest first.
  const firstPage = await list("?limit=2");
  assert.deepEqual(
    firstPage.challenges.map((c) => c.id),
    [ids[2], ids[1]],
  );
  assert.equal(firstPage.hasMore, true);
  assert.deepEqual(firstPage.counts, { active: 3, completed: 1 });

  const secondPage = await list(`?limit=2&before=${ids[1]}`);
  assert.deepEqual(
    secondPage.challenges.map((c) => c.id),
    [ids[0]],
  );
  assert.equal(secondPage.hasMore, false);

  const completed = await list("?status=completed");
  assert.deepEqual(
    completed.challenges.map((c) => c.id),
    [completedId],
  );

  const badStatus = await call(
    listHandler,
    db,
    await authed(players.creator, { url: "http://localhost/api/challenges?status=nope" }),
  );
  assert.equal(badStatus.status, 400);
});

test("create doubles: category derived, creator auto-accepted, others notified", async () => {
  const db = createTestDb();
  const players = seedPlayers(db);
  const challenge = await createDoubles(db, players);

  assert.equal(challenge.category, "mens_doubles");
  assert.equal(challenge.status, "pending");
  assert.equal(challenge.referee_accepted, false);
  const byId = new Map(challenge.players.map((p) => [p.id, p.accepted]));
  assert.equal(byId.get(players.creator.id), true);
  assert.equal(byId.get(players.partner.id), false);

  assert.equal(notificationsFor(db, players.creator.id).length, 0);
  for (const user of [players.partner, players.opp1, players.opp2, players.referee]) {
    const rows = notificationsFor(db, user.id);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].type, "challenge_received");
  }
});

test("create singles with refereeSelf marks referee accepted immediately", async () => {
  const db = createTestDb();
  const players = seedPlayers(db);
  const response = await call(
    createHandler,
    db,
    await authed(players.referee, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        format: "singles",
        team1StudentIds: [players.creator.student_id],
        team2StudentIds: [players.partner.student_id],
        refereeSelf: true,
      }),
    }),
  );
  assert.equal(response.status, 201);
  const body = (await response.json()) as {
    challenge: { category: string; referee_accepted: boolean };
  };
  assert.equal(body.challenge.category, "mens_singles");
  assert.equal(body.challenge.referee_accepted, true);
});

test("create rejects: creator not playing, referee-as-player, unknown student, banned player, category mismatch", async () => {
  const db = createTestDb();
  const players = seedPlayers(db);
  const post = async (user: SeededUser, body: unknown) =>
    call(
      createHandler,
      db,
      await authed(user, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );

  // Outsider creates a match they are not part of (and does not referee).
  assert.equal((await post(players.outsider, doublesBody(players))).status, 400);

  // Referee is also an opponent.
  assert.equal(
    (
      await post(players.creator, {
        ...doublesBody(players),
        refereeStudentId: players.opp1.student_id,
      })
    ).status,
    400,
  );

  // Unknown student_id.
  assert.equal(
    (
      await post(players.creator, {
        format: "singles",
        team1StudentIds: [players.creator.student_id],
        team2StudentIds: [sid(999)],
        refereeStudentId: players.referee.student_id,
      })
    ).status,
    400,
  );

  // Banned opponent.
  const banned = db.seedUser({
    studentId: sid(106),
    name: "Banned",
    gender: "male",
    status: "banned",
  });
  assert.equal(
    (
      await post(players.creator, {
        format: "singles",
        team1StudentIds: [players.creator.student_id],
        team2StudentIds: [banned.student_id],
        refereeStudentId: players.referee.student_id,
      })
    ).status,
    400,
  );

  // Category mismatch: MM team vs MF team.
  const female = db.seedUser({ studentId: sid(107), name: "F", gender: "female" });
  assert.equal(
    (
      await post(players.creator, {
        format: "doubles",
        team1StudentIds: [players.creator.student_id, players.partner.student_id],
        team2StudentIds: [players.opp1.student_id, female.student_id],
        refereeStudentId: players.referee.student_id,
      })
    ).status,
    400,
  );
});

test("active challenge limit (5) blocks creation involving a saturated participant", async () => {
  const db = createTestDb();
  const players = seedPlayers(db);
  // Five pending challenges already involving the partner (as opponent).
  for (let i = 0; i < 5; i++) {
    db.db
      .prepare(
        "INSERT INTO challenges (format, category, status, created_by, referee_id, expires_at, created_at, updated_at) " +
          "VALUES ('singles', 'mens_singles', 'pending', ?, ?, '2999-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')",
      )
      .run(players.opp1.id, players.referee.id);
    const row = db.db
      .prepare("SELECT last_insert_rowid() AS id")
      .get() as unknown as { id: number };
    db.db
      .prepare(
        "INSERT INTO challenge_participants (challenge_id, user_id, team) VALUES (?, ?, 1)",
      )
      .run(row.id, players.partner.id);
  }

  const response = await call(
    createHandler,
    db,
    await authed(players.creator, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(doublesBody(players)),
    }),
  );
  assert.equal(response.status, 409);
});

test("acceptance flow: individual accepts, idempotent re-accept, ready transition, outsider rejected", async () => {
  const db = createTestDb();
  const players = seedPlayers(db);
  const challenge = await createDoubles(db, players);
  const accept = async (user: SeededUser) =>
    callWithId(
      acceptHandler,
      db,
      await authed(user, {
        url: `http://localhost/api/challenges/${challenge.id}/accept`,
        method: "POST",
      }),
      challenge.id,
    );

  // Outsider cannot accept.
  assert.equal((await accept(players.outsider)).status, 403);

  // Partner accepts -> still pending, creator gets challenge_accepted.
  const partnerAccept = await accept(players.partner);
  assert.equal(partnerAccept.status, 200);
  assert.equal(
    notificationsFor(db, players.creator.id).filter(
      (n) => n.type === "challenge_accepted",
    ).length,
    1,
  );

  // Re-accept is idempotent, no extra notification.
  assert.equal((await accept(players.partner)).status, 200);
  assert.equal(
    notificationsFor(db, players.creator.id).filter(
      (n) => n.type === "challenge_accepted",
    ).length,
    1,
  );

  // Opponents accept.
  assert.equal((await accept(players.opp1)).status, 200);
  assert.equal((await accept(players.opp2)).status, 200);

  // Referee accepts last -> accepted status + challenge_ready to creator.
  const final = await accept(players.referee);
  assert.equal(final.status, 200);
  const body = (await final.json()) as { challenge: { status: string } };
  assert.equal(body.challenge.status, "accepted");
  assert.ok(
    notificationsFor(db, players.creator.id).some(
      (n) => n.type === "challenge_ready",
    ),
  );

  // Further accepts conflict once accepted.
  assert.equal((await accept(players.opp2)).status, 409);
});

test("decline cancels the challenge, notifies others, and blocks later accepts", async () => {
  const db = createTestDb();
  const players = seedPlayers(db);
  const challenge = await createDoubles(db, players);

  const declined = await callWithId(
    declineHandler,
    db,
    await authed(players.opp1, {
      url: `http://localhost/api/challenges/${challenge.id}/decline`,
      method: "POST",
    }),
    challenge.id,
  );
  assert.equal(declined.status, 200);
  const body = (await declined.json()) as { challenge: { status: string } };
  assert.equal(body.challenge.status, "declined");
  assert.ok(
    notificationsFor(db, players.creator.id).some(
      (n) => n.type === "challenge_declined",
    ),
  );

  const lateAccept = await callWithId(
    acceptHandler,
    db,
    await authed(players.opp2, {
      url: `http://localhost/api/challenges/${challenge.id}/accept`,
      method: "POST",
    }),
    challenge.id,
  );
  assert.equal(lateAccept.status, 409);
});

test("expired challenges transition lazily, notify once, and reject accepts", async () => {
  const db = createTestDb();
  const players = seedPlayers(db);
  const challenge = await createDoubles(db, players);
  db.db
    .prepare("UPDATE challenges SET expires_at = ? WHERE id = ?")
    .run(new Date(Date.now() - 1000).toISOString(), challenge.id);

  const accept = await callWithId(
    acceptHandler,
    db,
    await authed(players.partner, {
      url: `http://localhost/api/challenges/${challenge.id}/accept`,
      method: "POST",
    }),
    challenge.id,
  );
  assert.equal(accept.status, 409);

  const row = db.db
    .prepare("SELECT status FROM challenges WHERE id = ?")
    .get(challenge.id) as unknown as { status: string };
  assert.equal(row.status, "expired");
  assert.ok(
    notificationsFor(db, players.creator.id).some(
      (n) => n.type === "challenge_expired",
    ),
  );

  // Listing again does not re-notify.
  const before = notificationsFor(db, players.creator.id).length;
  await call(
    listHandler,
    db,
    await authed(players.creator, {
      url: "http://localhost/api/challenges",
    }),
  );
  const after = notificationsFor(db, players.creator.id).length;
  assert.equal(after, before);
});

test("list/detail visibility: involved users see it, outsiders are forbidden, missing is 404", async () => {
  const db = createTestDb();
  const players = seedPlayers(db);
  const challenge = await createDoubles(db, players);

  const creatorList = await call(
    listHandler,
    db,
    await authed(players.creator, { url: "http://localhost/api/challenges" }),
  );
  const listBody = (await creatorList.json()) as {
    challenges: { id: number }[];
  };
  assert.deepEqual(
    listBody.challenges.map((c) => c.id),
    [challenge.id],
  );

  const outsiderList = await call(
    listHandler,
    db,
    await authed(players.outsider, { url: "http://localhost/api/challenges" }),
  );
  const outsiderBody = (await outsiderList.json()) as { challenges: unknown[] };
  assert.equal(outsiderBody.challenges.length, 0);

  const outsiderDetail = await callWithId(
    detailHandler,
    db,
    await authed(players.outsider, {
      url: `http://localhost/api/challenges/${challenge.id}`,
    }),
    challenge.id,
  );
  assert.equal(outsiderDetail.status, 403);

  const missing = await callWithId(
    detailHandler,
    db,
    await authed(players.creator, {
      url: "http://localhost/api/challenges/99999",
    }),
    99999,
  );
  assert.equal(missing.status, 404);
});

test("challenges: PUT/DELETE by id — creator only, approvals reset, pending-only delete", async () => {
  const db = createTestDb();
  const players = seedPlayers(db);
  const challenge = await createDoubles(db, players);

  const putReq = async (user: SeededUser, body: unknown) => {
    const token = await signSessionToken({ id: user.id, role: user.role }, TEST_SECRET);
    return callWithId(putHandler, db, new Request("http://localhost/api/challenges/" + challenge.id, {
      method: "PUT", headers: { Cookie: `session=${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
    }), challenge.id);
  };
  const swapped = {
    format: "doubles",
    team1StudentIds: [players.creator.student_id, players.opp1.student_id],
    team2StudentIds: [players.partner.student_id, players.opp2.student_id],
    refereeStudentId: players.referee.student_id,
  };

  // Non-creator cannot edit.
  assert.equal((await putReq(players.partner, swapped)).status, 403);
  // Invalid player rejected.
  assert.equal((await putReq(players.creator, { ...swapped, team2StudentIds: [players.partner.student_id, "202600000999"] })).status, 400);

  const ok = await putReq(players.creator, swapped);
  assert.equal(ok.status, 200);
  const updated = ((await ok.json()) as { challenge: { status: string; players: { student_id: string; accepted: boolean }[]; referee_accepted: boolean } }).challenge;
  assert.equal(updated.status, "pending");
  // Creator auto-accepted; moved players must re-accept.
  const byId = new Map(updated.players.map((p) => [p.student_id, p.accepted]));
  assert.equal(byId.get(players.creator.student_id), true);
  assert.equal(byId.get(players.opp1.student_id), false);
  assert.equal(updated.referee_accepted, false);

  const delReq = async (user: SeededUser) => {
    const token = await signSessionToken({ id: user.id, role: user.role }, TEST_SECRET);
    return callWithId(deleteHandler, db, new Request("http://localhost/api/challenges/" + challenge.id, {
      method: "DELETE", headers: { Cookie: `session=${token}` },
    }), challenge.id);
  };
  assert.equal((await delReq(players.partner)).status, 403);
  assert.equal((await delReq(players.creator)).status, 200);
  assert.equal((await delReq(players.creator)).status, 404);
});

async function challengeFixture() {
  const db = createTestDb();
  const p = seedPlayers(db);
  const { id } = await createDoubles(db, p);
  const request = async (handler: unknown, user: SeededUser, method: string, body?: unknown) =>
    callWithId(handler, db, await authed(user, { method, body: JSON.stringify(body) }), id);
  const replacement = {
    format: "singles",
    team1StudentIds: [p.creator.student_id],
    team2StudentIds: [p.opp1.student_id],
    refereeStudentId: p.outsider.student_id,
  };
  const accept = (user: SeededUser) => request(acceptHandler, user, "POST");
  return {
    db, p, id, request, accept,
    approve: async () => {
      for (const user of [p.partner, p.opp1, p.opp2, p.referee]) {
        assert.equal((await accept(user)).status, 200);
      }
    },
    edit: () => request(putHandler, p.creator, "PUT", replacement),
    remove: () => request(deleteHandler, p.creator, "DELETE"),
    start: (user = p.referee) => request(startHandler, user, "POST"),
  };
}

test("expired challenge rejects edit and delete and sends expiry only once", async () => {
  const { db, p, edit, remove } = await challengeFixture();
  db.db.exec("UPDATE challenges SET expires_at = '2000-01-01T00:00:00.000Z'");
  assert.equal((await edit()).status, 409);
  assert.equal((await remove()).status, 409);
  assert.equal(db.db.prepare("SELECT status FROM challenges").get()?.status, "expired");
  assert.deepEqual(notificationsFor(db, p.partner.id).map(n => n.type),
    ["challenge_received", "challenge_expired"]);
  assert.equal(db.db.prepare("SELECT * FROM audit_log WHERE action='challenge.delete'").get(), undefined);
});

test("editing accepted teams revokes removed users, reinvites the new roster and requires reapproval", async () => {
  const { db, p, id, request, approve, remove, edit, accept, start } = await challengeFixture();
  await approve();
  assert.equal((await remove()).status, 409);
  db.db.exec("DELETE FROM notifications");
  assert.equal((await edit()).status, 200);
  for (const user of [p.partner, p.opp2, p.referee]) {
    assert.equal((await request(detailHandler, user, "GET")).status, 403);
    assert.equal((await accept(user)).status, 403);
    assert.deepEqual(notificationsFor(db, user.id).map(n => n.type), ["challenge_updated"]);
  }
  assert.equal(notificationsFor(db, p.creator.id).length, 0);
  for (const user of [p.opp1, p.outsider]) {
    const notices = notificationsFor(db, user.id);
    assert.deepEqual(notices.map(n => n.type), ["challenge_received"]);
    assert.deepEqual(JSON.parse(notices[0].data), { challengeId: id, category: "mens_singles" });
  }
  assert.equal((await start()).status, 403);
  assert.equal((await accept(p.outsider)).status, 200);
  assert.equal((await start(p.outsider)).status, 409);
  assert.equal((await accept(p.opp1)).status, 200);
  assert.equal((await start(p.outsider)).status, 201);
});

test("pending deletion removes participants and audits and notifies exactly once", async () => {
  const { db, p, remove } = await challengeFixture();
  db.db.exec("DELETE FROM notifications");
  assert.equal((await remove()).status, 200);
  assert.equal((await remove()).status, 404);
  assert.equal(db.db.prepare("SELECT * FROM challenge_participants").get(), undefined);
  assert.equal(db.db.prepare("SELECT * FROM audit_log WHERE action='challenge.delete'").all().length, 1);
  for (const user of [p.partner, p.opp1, p.opp2, p.referee]) {
    assert.deepEqual(notificationsFor(db, user.id).map(n => n.type), ["challenge_updated"]);
  }
  assert.equal(notificationsFor(db, p.creator.id).length, 0);
  assert.equal(notificationsFor(db, p.outsider.id).length, 0);
});

// Finish a real competing request after the first handler reads the roster.
function afterRosterRead(db: ReturnType<typeof createTestDb>, compete: () => Promise<void>) {
  const prepare = db.DB.prepare.bind(db.DB);
  db.DB.prepare = (sql) => {
    const statement = prepare(sql);
    if (sql.startsWith("SELECT user_id FROM challenge_participants")) {
      db.DB.prepare = prepare;
      const all = statement.all.bind(statement);
      statement.all = async <T>() => {
        const rows = await all<T>();
        await compete();
        return rows;
      };
    }
    return statement;
  };
}

for (const operation of ["edit", "delete"] as const) {
  test(`start wins against stale ${operation}: preserve both rosters, match, audit and notifications`, async () => {
    const { db, approve, edit, remove, start } = await challengeFixture();
    if (operation === "edit") await approve();
    const snapshot = () => [
      "challenges", "challenge_participants", "matches", "match_participants", "audit_log", "notifications",
    ].map(table => db.db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all());
    let started: ReturnType<typeof snapshot> | undefined;
    afterRosterRead(db, async () => {
      if (operation === "delete") await approve();
      assert.equal((await start()).status, 201);
      started = snapshot();
    });
    assert.equal((await (operation === "edit" ? edit() : remove())).status, 409);
    assert.ok(started);
    assert.deepEqual(snapshot(), started);
  });
}

test("edit wins against stale start: no match or start notification until reapproval", async () => {
  const { db, approve, edit, start } = await challengeFixture();
  await approve();
  afterRosterRead(db, async () => {
    assert.equal((await edit()).status, 200);
  });
  assert.equal((await start()).status, 409);
  assert.equal(db.db.prepare("SELECT * FROM matches").get(), undefined);
  assert.equal(db.db.prepare("SELECT status FROM challenges").get()?.status, "pending");
  assert.equal(db.db.prepare("SELECT * FROM notifications WHERE type='challenge_started'").get(), undefined);
});

test("stale start cannot recreate an edited and then deleted challenge", async () => {
  const { db, approve, start, edit, remove } = await challengeFixture();
  await approve();
  afterRosterRead(db, async () => {
    assert.equal((await edit()).status, 200);
    assert.equal((await remove()).status, 200);
  });
  assert.equal((await start()).status, 409);
  for (const table of ["challenges", "challenge_participants", "matches", "match_participants"]) {
    assert.equal(db.db.prepare(`SELECT * FROM ${table}`).get(), undefined);
  }
  assert.equal(db.db.prepare("SELECT * FROM notifications WHERE type='challenge_started'").get(), undefined);
});

for (const action of ["accept", "decline"] as const) {
  test(`stale referee ${action} cannot reopen or cancel a started match`, async () => {
    const { db, p, accept, request, start, edit } = await challengeFixture();
    for (const user of [p.partner, p.opp1, p.opp2]) {
      assert.equal((await accept(user)).status, 200);
    }
    afterRosterRead(db, async () => {
      assert.equal((await accept(p.referee)).status, 200);
      assert.equal((await start()).status, 201);
    });
    const response = await request(action === "accept" ? acceptHandler : declineHandler, p.referee, "POST");
    assert.equal((await edit()).status, 409);
    assert.equal(db.db.prepare("SELECT status FROM challenges").get()?.status, "started");
    assert.equal(response.status, 409);
    assert.equal(notificationsFor(db, p.creator.id).filter(n => n.type === "challenge_ready").length, 1);
  });
}

test("an old invitation cannot approve the replacement roster", async () => {
  const { db, p, accept, edit, start } = await challengeFixture();
  afterRosterRead(db, async () => {
    assert.equal((await edit()).status, 200);
    assert.equal((await accept(p.outsider)).status, 200);
  });
  const stale = await accept(p.opp1);
  assert.equal((await start(p.outsider)).status, 409);
  assert.equal(stale.status, 409);
  assert.equal(db.db.prepare("SELECT * FROM notifications WHERE type='challenge_ready'").get(), undefined);
  assert.equal((await accept(p.opp1)).status, 200);
  assert.equal((await start(p.outsider)).status, 201);
});

test("start checks current approvals even if the challenge status says accepted", async () => {
  const { db, approve, start } = await challengeFixture();
  await approve();
  db.db.exec("UPDATE challenge_participants SET accepted_at = NULL WHERE team = 2");
  assert.equal((await start()).status, 409);
  assert.equal(db.db.prepare("SELECT * FROM matches").get(), undefined);
});
