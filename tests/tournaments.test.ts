import assert from "node:assert/strict";
import test from "node:test";
import { onRequestPost as registerHandler } from "../functions/api/tournaments/[id]/register.ts";
import { onRequestPost as withdrawPartnerHandler } from "../functions/api/tournaments/[id]/entries/[entryId]/withdraw-partner.ts";
import { onRequestPost as withdrawEntryHandler } from "../functions/api/tournaments/[id]/entries/[entryId]/withdraw.ts";
import { onRequestGet as publicDetailHandler } from "../functions/api/tournaments/[id].ts";
import {
  onRequestPost as createHandler,
  onRequestGet as supervisorListHandler,
} from "../functions/api/supervisor/tournaments.ts";
import { onRequestPost as openHandler } from "../functions/api/supervisor/tournaments/[id]/registration/open.ts";
import { onRequestPost as closeHandler } from "../functions/api/supervisor/tournaments/[id]/registration/close.ts";
import { onRequestGet as entriesHandler } from "../functions/api/supervisor/tournaments/[id]/entries.ts";
import { onRequestPost as removeEntryHandler } from "../functions/api/supervisor/tournaments/[id]/entries/remove.ts";
import { signSessionToken } from "../functions/lib/session.ts";
import { createTestDb, TEST_SECRET, type SeededUser } from "./fakeD1.ts";

type Handler = (ctx: unknown) => Promise<Response>;
type Db = ReturnType<typeof createTestDb>;

const sid = (n: number) => `2026${String(n).padStart(8, "0")}`;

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
      studentId: sid(301),
      name: "Supervisor",
      gender: "female",
      role: "supervisor",
    }),
    m1: db.seedUser({ studentId: sid(101), name: "Male One", gender: "male" }),
    m2: db.seedUser({ studentId: sid(102), name: "Male Two", gender: "male" }),
    m3: db.seedUser({ studentId: sid(103), name: "Male Three", gender: "male" }),
    f1: db.seedUser({ studentId: sid(201), name: "Female One", gender: "female" }),
    f2: db.seedUser({ studentId: sid(202), name: "Female Two", gender: "female" }),
  };
}

function createBody(overrides: object = {}) {
  return {
    title: "Spring Open",
    startsOn: "2027-03-10",
    endsOn: "2027-03-12",
    announcement: "All welcome",
    venue: "Court 1-3",
    categories: [
      { category: "mens_singles", entryCap: 2 },
      { category: "mixed_doubles" },
    ],
    ...overrides,
  };
}

async function createTournament(
  db: Db,
  supervisor: SeededUser,
  body: unknown = createBody(),
): Promise<number> {
  const response = await call(
    createHandler,
    db,
    await jsonPost(supervisor, "http://localhost/api/supervisor/tournaments", body),
  );
  assert.equal(response.status, 201);
  const data = (await response.json()) as { tournament: { id: number } };
  return data.tournament.id;
}

async function openTournament(db: Db, supervisor: SeededUser, id: number) {
  const response = await call(
    openHandler,
    db,
    await authed(supervisor, {
      url: `http://localhost/api/supervisor/tournaments/${id}/registration/open`,
      method: "POST",
    }),
    { id: String(id) },
  );
  assert.equal(response.status, 200);
}

async function register(
  db: Db,
  user: SeededUser,
  tournamentId: number,
  body: unknown,
) {
  return call(
    registerHandler,
    db,
    await jsonPost(
      user,
      `http://localhost/api/tournaments/${tournamentId}/register`,
      body,
    ),
    { id: String(tournamentId) },
  );
}

function notificationsOf(db: Db, userId: number): { type: string }[] {
  return db.db
    .prepare("SELECT type FROM notifications WHERE user_id = ? ORDER BY id ASC")
    .all(userId) as unknown as { type: string }[];
}

test("create: supervisor-only, validation, audit, draft hidden from public", async () => {
  const db = createTestDb();
  const players = seedUsers(db);

  const byPlayer = await call(
    createHandler,
    db,
    await jsonPost(players.m1, "http://localhost/api/supervisor/tournaments", createBody()),
  );
  assert.equal(byPlayer.status, 403);

  const badDates = await call(
    createHandler,
    db,
    await jsonPost(
      players.supervisor,
      "http://localhost/api/supervisor/tournaments",
      createBody({ startsOn: "2027-03-12", endsOn: "2027-03-10" }),
    ),
  );
  assert.equal(badDates.status, 400);

  const dupCategory = await call(
    createHandler,
    db,
    await jsonPost(
      players.supervisor,
      "http://localhost/api/supervisor/tournaments",
      createBody({
        categories: [{ category: "mens_singles" }, { category: "mens_singles" }],
      }),
    ),
  );
  assert.equal(dupCategory.status, 400);

  const id = await createTournament(db, players.supervisor);

  const guestDraft = await call(
    publicDetailHandler,
    db,
    new Request(`http://localhost/api/tournaments/${id}`),
    { id: String(id) },
  );
  assert.equal(guestDraft.status, 401);
  const publicDraft = await call(
    publicDetailHandler,
    db,
    await authed(players.m1, { url: `http://localhost/api/tournaments/${id}` }),
    { id: String(id) },
  );
  assert.equal(publicDraft.status, 404);

  const list = await call(
    supervisorListHandler,
    db,
    await authed(players.supervisor, { url: "http://localhost/api/supervisor/tournaments" }),
  );
  assert.equal(list.status, 200);

  const audit = db.db
    .prepare("SELECT action FROM audit_log WHERE action = 'tournament.create'")
    .all() as unknown as unknown[];
  assert.equal(audit.length, 1);
});

test("registration flow: open gate, eligibility, partner rules, duplicates, cap, deadline, max entries", async () => {
  const db = createTestDb();
  const players = seedUsers(db);
  const id = await createTournament(db, players.supervisor);

  // Not open yet.
  assert.equal(
    (await register(db, players.m1, id, { category: "mens_singles" })).status,
    409,
  );

  await openTournament(db, players.supervisor, id);

  // Gender eligibility.
  assert.equal(
    (await register(db, players.f1, id, { category: "mens_singles" })).status,
    400,
  );
  // Partner supplied for singles.
  assert.equal(
    (
      await register(db, players.m1, id, {
        category: "mens_singles",
        partnerStudentId: players.m2.student_id,
      })
    ).status,
    400,
  );
  // Valid singles entry (cap is 2).
  assert.equal(
    (await register(db, players.m1, id, { category: "mens_singles" })).status,
    201,
  );
  // Duplicate in same category.
  assert.equal(
    (await register(db, players.m1, id, { category: "mens_singles" })).status,
    409,
  );
  // Second entry fills the cap; third user is full out.
  assert.equal(
    (await register(db, players.m2, id, { category: "mens_singles" })).status,
    201,
  );
  assert.equal(
    (await register(db, players.m3, id, { category: "mens_singles" })).status,
    409,
  );

  // Mixed doubles: partner required, composition enforced, partner notified.
  assert.equal(
    (await register(db, players.m1, id, { category: "mixed_doubles" })).status,
    400,
  );
  assert.equal(
    (
      await register(db, players.m1, id, {
        category: "mixed_doubles",
        partnerStudentId: players.m2.student_id,
      })
    ).status,
    400,
  );
  const mixed = await register(db, players.m1, id, {
    category: "mixed_doubles",
    partnerStudentId: players.f1.student_id,
  });
  assert.equal(mixed.status, 201);
  assert.ok(
    notificationsOf(db, players.f1.id).some((n) => n.type === "tournament_registration"),
  );

  // Partner (now entered in mixed) cannot also enter mixed as registrant.
  assert.equal(
    (
      await register(db, players.f1, id, {
        category: "mixed_doubles",
        partnerStudentId: players.m2.student_id,
      })
    ).status,
    409,
  );

  // Public detail shows counts/status.
  const detail = await call(
    publicDetailHandler,
    db,
    await authed(players.m1, { url: `http://localhost/api/tournaments/${id}` }),
    { id: String(id) },
  );
  assert.equal(detail.status, 200);
  const detailBody = (await detail.json()) as {
    categories: { category: string; entry_count: number; registration_status: string }[];
  };
  const ms = detailBody.categories.find((c) => c.category === "mens_singles")!;
  assert.equal(ms.entry_count, 2);
  assert.equal(ms.registration_status, "full");
});

test("deadline and max-entries are enforced", async () => {
  const db = createTestDb();
  const players = seedUsers(db);
  const id = await createTournament(
    db,
    players.supervisor,
    createBody({
      maxEntriesPerStudent: 1,
      categories: [
        {
          category: "mens_singles",
          registrationDeadline: "2020-01-01T00:00:00.000Z",
        },
        { category: "mens_doubles" },
      ],
    }),
  );
  await openTournament(db, players.supervisor, id);

  // Deadline passed (status still open).
  assert.equal(
    (await register(db, players.m1, id, { category: "mens_singles" })).status,
    409,
  );
  // Enter MD, then a second entry exceeds max=1.
  assert.equal(
    (
      await register(db, players.m1, id, {
        category: "mens_doubles",
        partnerStudentId: players.m2.student_id,
      })
    ).status,
    201,
  );
  assert.equal(
    (
      await register(db, players.m1, id, {
        category: "mens_doubles",
        partnerStudentId: players.m3.student_id,
      })
    ).status,
    409,
  );
});

test("partner withdraw deletes the entry and notifies the registrant; registrant withdraw notifies partner", async () => {
  const db = createTestDb();
  const players = seedUsers(db);
  const id = await createTournament(db, players.supervisor);
  await openTournament(db, players.supervisor, id);

  const mixed = await register(db, players.m1, id, {
    category: "mixed_doubles",
    partnerStudentId: players.f1.student_id,
  });
  assert.equal(mixed.status, 201);
  const entryId = ((await mixed.json()) as { entry: { id: number } }).entry.id;

  const byStranger = await call(
    withdrawPartnerHandler,
    db,
    await authed(players.m2, {
      url: `http://localhost/api/tournaments/${id}/entries/${entryId}/withdraw-partner`,
      method: "POST",
    }),
    { id: String(id), entryId: String(entryId) },
  );
  assert.equal(byStranger.status, 403);

  const byPartner = await call(
    withdrawPartnerHandler,
    db,
    await authed(players.f1, {
      url: `http://localhost/api/tournaments/${id}/entries/${entryId}/withdraw-partner`,
      method: "POST",
    }),
    { id: String(id), entryId: String(entryId) },
  );
  assert.equal(byPartner.status, 200);
  assert.ok(
    notificationsOf(db, players.m1.id).some(
      (n) => n.type === "tournament_partner_withdrawn",
    ),
  );
  const remaining = db.db
    .prepare("SELECT COUNT(*) AS n FROM tournament_entries")
    .get() as unknown as { n: number };
  assert.equal(remaining.n, 0);

  // Registrant withdraws a fresh entry; partner is notified.
  const again = await register(db, players.m1, id, {
    category: "mixed_doubles",
    partnerStudentId: players.f2.student_id,
  });
  const entry2 = ((await again.json()) as { entry: { id: number } }).entry.id;
  const byRegistrant = await call(
    withdrawEntryHandler,
    db,
    await authed(players.m1, {
      url: `http://localhost/api/tournaments/${id}/entries/${entry2}/withdraw`,
      method: "POST",
    }),
    { id: String(id), entryId: String(entry2) },
  );
  assert.equal(byRegistrant.status, 200);
  assert.ok(
    notificationsOf(db, players.f2.id).some(
      (n) => n.type === "tournament_entry_withdrawn",
    ),
  );
});

test("supervisor entries view flags anomalies and removal audits + notifies", async () => {
  const db = createTestDb();
  const players = seedUsers(db);
  const id = await createTournament(db, players.supervisor);
  await openTournament(db, players.supervisor, id);

  const entered = await register(db, players.m1, id, {
    category: "mixed_doubles",
    partnerStudentId: players.f1.student_id,
  });
  const entryId = ((await entered.json()) as { entry: { id: number } }).entry.id;

  // Corrupt entry inserted directly (doubles without a partner) -> flag.
  db.db
    .prepare(
      "INSERT INTO tournament_entries (tournament_id, category, registrant_id, partner_id, registrant_student_id, partner_student_id, created_at) VALUES (?, 'mixed_doubles', ?, NULL, ?, NULL, '2026-01-01T00:00:00.000Z')",
    )
    .run(id, players.m2.id, players.m2.student_id);

  const view = await call(
    entriesHandler,
    db,
    await authed(players.supervisor, {
      url: `http://localhost/api/supervisor/tournaments/${id}/entries`,
    }),
    { id: String(id) },
  );
  assert.equal(view.status, 200);
  const body = (await view.json()) as {
    categories: {
      category: string;
      entries: { id: number; flags: string[] }[];
    }[];
  };
  const mixed = body.categories.find((c) => c.category === "mixed_doubles")!;
  assert.equal(mixed.entries.length, 2);
  assert.ok(mixed.entries.some((e) => e.flags.includes("partner_missing")));
  assert.ok(mixed.entries.some((e) => e.id === entryId && e.flags.length === 0));

  // Supervisor removes the valid entry: audit + notification.
  const removed = await call(
    removeEntryHandler,
    db,
    await jsonPost(
      players.supervisor,
      `http://localhost/api/supervisor/tournaments/${id}/entries/remove`,
      { entryId },
    ),
    { id: String(id) },
  );
  assert.equal(removed.status, 200);
  const audit = db.db
    .prepare("SELECT action, target_student_id FROM audit_log WHERE action = 'tournament.entry_remove'")
    .all() as unknown as { action: string; target_student_id: string }[];
  assert.equal(audit.length, 1);
  assert.equal(audit[0].target_student_id, players.m1.student_id);
  assert.ok(
    notificationsOf(db, players.m1.id).some(
      (n) => n.type === "tournament_entry_removed",
    ),
  );

  // Closing registration blocks further entries.
  const closed = await call(
    closeHandler,
    db,
    await authed(players.supervisor, {
      url: `http://localhost/api/supervisor/tournaments/${id}/registration/close`,
      method: "POST",
    }),
    { id: String(id) },
  );
  assert.equal(closed.status, 200);
  assert.equal(
    (await register(db, players.m3, id, { category: "mixed_doubles", partnerStudentId: players.f2.student_id })).status,
    409,
  );
});

test("tournaments: PUT/DELETE by id enforce lifecycle and permissions", async () => {
  const { onRequestPut: putHandler, onRequestDelete: deleteHandler } = await import("../functions/api/supervisor/tournaments/[id].ts");
  const db = createTestDb();
  const users = seedUsers(db);
  const created = (await (await call(createHandler, db, await jsonPost(users.supervisor, "http://localhost/api/supervisor/tournaments", createBody()))).json()) as { tournament: { id: number } };
  const id = created.tournament.id;

  const put = async (user: SeededUser, body: unknown) => {
    const token = await signSessionToken({ id: user.id, role: user.role }, TEST_SECRET);
    return call(putHandler, db, new Request("http://localhost/api/supervisor/tournaments/" + id, {
      method: "PUT", headers: { Cookie: `session=${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
    }), { id: String(id) });
  };
  const valid = { title: "Renamed Open", startsOn: "2027-03-11", endsOn: "2027-03-13", announcement: "Updated", venue: "Court 2" };

  assert.equal((await put(users.m1, valid)).status, 403);
  assert.equal((await put(users.supervisor, { ...valid, endsOn: "2027-03-01" })).status, 400);
  assert.equal((await put(users.supervisor, { ...valid, status: "live" })).status, 400);
  const ok = await put(users.supervisor, valid);
  assert.equal(ok.status, 200);
  assert.equal(((await ok.json()) as { tournament: { title: string } }).tournament.title, "Renamed Open");

  const del = async (user: SeededUser) => {
    const token = await signSessionToken({ id: user.id, role: user.role }, TEST_SECRET);
    return call(deleteHandler, db, new Request("http://localhost/api/supervisor/tournaments/" + id, {
      method: "DELETE", headers: { Cookie: `session=${token}` },
    }), { id: String(id) });
  };
  assert.equal((await del(users.m1)).status, 403);

  // Open registration: delete must be refused.
  const openRes = await call(openHandler, db, await jsonPost(users.supervisor, "http://localhost/x", {}), { id: String(id) });
  assert.equal(openRes.status, 200);
  assert.equal((await del(users.supervisor)).status, 409);
  assert.equal((await put(users.supervisor, { ...valid, title: "Still editable while open" })).status, 200);

  // Fresh draft can be deleted.
  const second = (await (await call(createHandler, db, await jsonPost(users.supervisor, "http://localhost/api/supervisor/tournaments", createBody({ title: "Delete me" })))).json()) as { tournament: { id: number } };
  const token = await signSessionToken({ id: users.supervisor.id, role: users.supervisor.role }, TEST_SECRET);
  const del2 = await call(deleteHandler, db, new Request("http://localhost/api/supervisor/tournaments/" + second.tournament.id, {
    method: "DELETE", headers: { Cookie: `session=${token}` },
  }), { id: String(second.tournament.id) });
  assert.equal(del2.status, 200);
  assert.equal((db.db.prepare("SELECT COUNT(*) AS n FROM tournaments WHERE id = ?").get(second.tournament.id) as { n: number }).n, 0);
  assert.equal((db.db.prepare("SELECT COUNT(*) AS n FROM tournament_categories WHERE tournament_id = ?").get(second.tournament.id) as { n: number }).n, 0);
  assert.equal((db.db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'tournament.delete' AND target_id = ?").get(second.tournament.id) as { n: number }).n, 1);
});

test("tournaments: draft edits validate fields, authorize roles and audit one update", async () => {
  const {
    onRequestGet: getSupervisorHandler,
    onRequestPut: putHandler,
    onRequestDelete: deleteHandler,
  } = await import("../functions/api/supervisor/tournaments/[id].ts");
  const db = createTestDb();
  const users = seedUsers(db);
  const id = await createTournament(db, users.supervisor);
  const url = `http://localhost/api/supervisor/tournaments/${id}`;

  assert.equal((await call(supervisorListHandler, db, new Request("http://localhost/api/supervisor/tournaments"))).status, 401);
  assert.equal((await call(getSupervisorHandler, db, new Request(url), { id: String(id) })).status, 401);
  assert.equal((await call(putHandler, db, new Request(url, { method: "PUT", body: "{}" }), { id: String(id) })).status, 401);
  assert.equal((await call(deleteHandler, db, new Request(url, { method: "DELETE" }), { id: String(id) })).status, 401);

  assert.equal((await call(supervisorListHandler, db, await authed(users.m1, { url: "http://localhost/api/supervisor/tournaments" }))).status, 403);
  assert.equal((await call(getSupervisorHandler, db, await authed(users.m1, { url }), { id: String(id) })).status, 403);

  const put = async (body: unknown) =>
    call(
      putHandler,
      db,
      new Request(url, {
        method: "PUT",
        headers: {
          Cookie: `session=${await signSessionToken({ id: users.supervisor.id, role: users.supervisor.role }, TEST_SECRET)}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      }),
      { id: String(id) },
    );

  const valid = {
    title: "Draft renamed",
    venue: "Court 4",
  };
  const updated = await put(valid);
  assert.equal(updated.status, 200);
  const updatedBody = (await updated.json()) as {
    tournament: { title: string; venue: string; starts_on: string; ends_on: string };
  };
  assert.equal(updatedBody.tournament.title, "Draft renamed");
  assert.equal(updatedBody.tournament.venue, "Court 4");
  assert.equal(updatedBody.tournament.starts_on, "2027-03-10");
  assert.equal(updatedBody.tournament.ends_on, "2027-03-12");

  assert.equal((await put({ ...valid, title: "   " })).status, 400);
  assert.equal((await put({ ...valid, startsOn: "2027-03-14", endsOn: "2027-03-13" })).status, 400);
  assert.equal((await put({ ...valid, unexpected: true })).status, 400);

  const audits = db.db
    .prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'tournament.update' AND target_id = ?")
    .get(id) as { n: number };
  assert.equal(audits.n, 1);
  const stored = db.db
    .prepare("SELECT title, venue FROM tournaments WHERE id = ?")
    .get(id) as { title: string; venue: string };
  assert.equal(stored.title, "Draft renamed");
  assert.equal(stored.venue, "Court 4");
});

test("tournaments: deleting a draft with an existing entry returns 409 and preserves dependents", async () => {
  const { onRequestDelete: deleteHandler } = await import("../functions/api/supervisor/tournaments/[id].ts");
  const db = createTestDb();
  const users = seedUsers(db);
  const id = await createTournament(db, users.supervisor);
  db.db
    .prepare(
      "INSERT INTO tournament_entries (tournament_id, category, registrant_id, registrant_student_id, created_at) VALUES (?, 'mens_singles', ?, ?, '2026-12-24T00:00:00.000Z')",
    )
    .run(id, users.m1.id, users.m1.student_id);

  const token = await signSessionToken({ id: users.supervisor.id, role: users.supervisor.role }, TEST_SECRET);
  const response = await call(
    deleteHandler,
    db,
    new Request(`http://localhost/api/supervisor/tournaments/${id}`, {
      method: "DELETE",
      headers: { Cookie: `session=${token}` },
    }),
    { id: String(id) },
  );
  assert.equal(response.status, 409);

  assert.equal((db.db.prepare("SELECT COUNT(*) AS n FROM tournaments WHERE id = ?").get(id) as { n: number }).n, 1);
  assert.equal((db.db.prepare("SELECT COUNT(*) AS n FROM tournament_categories WHERE tournament_id = ?").get(id) as { n: number }).n, 2);
  assert.equal((db.db.prepare("SELECT COUNT(*) AS n FROM tournament_entries WHERE tournament_id = ?").get(id) as { n: number }).n, 1);
  assert.equal((db.db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'tournament.delete' AND target_id = ?").get(id) as { n: number }).n, 0);
});

test("tournaments: stale draft deletion returns 409 and preserves categories and audit", async () => {
  const { onRequestDelete: deleteHandler } = await import("../functions/api/supervisor/tournaments/[id].ts");
  const db = createTestDb();
  const users = seedUsers(db);
  const id = await createTournament(db, users.supervisor);

  const originalBatch = db.DB.batch.bind(db.DB);
  (db.DB as unknown as { batch: typeof db.DB.batch }).batch = async (statements) => {
    db.db
      .prepare("UPDATE tournaments SET status = 'registration_open' WHERE id = ?")
      .run(id);
    return originalBatch(statements);
  };

  const token = await signSessionToken({ id: users.supervisor.id, role: users.supervisor.role }, TEST_SECRET);
  const response = await call(
    deleteHandler,
    db,
    new Request(`http://localhost/api/supervisor/tournaments/${id}`, {
      method: "DELETE",
      headers: { Cookie: `session=${token}` },
    }),
    { id: String(id) },
  );
  assert.equal(response.status, 409);

  const stored = db.db
    .prepare("SELECT status FROM tournaments WHERE id = ?")
    .get(id) as { status: string } | undefined;
  assert.equal(stored?.status, "registration_open");
  assert.equal((db.db.prepare("SELECT COUNT(*) AS n FROM tournament_categories WHERE tournament_id = ?").get(id) as { n: number }).n, 2);
  assert.equal((db.db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'tournament.delete' AND target_id = ?").get(id) as { n: number }).n, 0);
});

test("tournaments: completed events reject edits and deletes without mutation or audit", async () => {
  const {
    onRequestPut: putHandler,
    onRequestDelete: deleteHandler,
  } = await import("../functions/api/supervisor/tournaments/[id].ts");
  const db = createTestDb();
  const users = seedUsers(db);
  const id = await createTournament(db, users.supervisor);
  db.db.prepare("UPDATE tournaments SET status = 'completed' WHERE id = ?").run(id);

  const before = db.db
    .prepare("SELECT title, starts_on, ends_on, venue, status FROM tournaments WHERE id = ?")
    .get(id) as { title: string; starts_on: string; ends_on: string; venue: string; status: string };

  const token = await signSessionToken({ id: users.supervisor.id, role: users.supervisor.role }, TEST_SECRET);
  const request = (method: string, body?: unknown) =>
    new Request(`http://localhost/api/supervisor/tournaments/${id}`, {
      method,
      headers: {
        Cookie: `session=${token}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  assert.equal(
    (
      await call(
        putHandler,
        db,
        request("PUT", {
          title: "Changed after completion",
          startsOn: "2027-03-11",
          endsOn: "2027-03-13",
          announcement: "Changed",
          venue: "Other",
        }),
        { id: String(id) },
      )
    ).status,
    409,
  );
  assert.equal((await call(deleteHandler, db, request("DELETE"), { id: String(id) })).status, 409);

  assert.deepEqual(
    db.db
      .prepare("SELECT title, starts_on, ends_on, venue, status FROM tournaments WHERE id = ?")
      .get(id) as typeof before,
    before,
  );
  assert.equal((db.db.prepare("SELECT COUNT(*) AS n FROM tournament_categories WHERE tournament_id = ?").get(id) as { n: number }).n, 2);
  assert.equal(
    (
      db.db
        .prepare(
          "SELECT COUNT(*) AS n FROM audit_log WHERE target_id = ? AND action IN ('tournament.update', 'tournament.delete')",
        )
        .get(id) as { n: number }
    ).n,
    0,
  );
});
