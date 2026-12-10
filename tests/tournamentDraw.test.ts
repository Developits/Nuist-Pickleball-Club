import assert from "node:assert/strict";
import test from "node:test";
import { onRequestPost as registerHandler } from "../functions/api/tournaments/[id]/register.ts";
import { onRequestPost as createHandler } from "../functions/api/supervisor/tournaments.ts";
import { onRequestPost as openHandler } from "../functions/api/supervisor/tournaments/[id]/registration/open.ts";
import { onRequestPost as closeHandler } from "../functions/api/supervisor/tournaments/[id]/registration/close.ts";
import { onRequestPost as generateHandler } from "../functions/api/supervisor/tournaments/[id]/draw/generate.ts";
import { onRequestPost as publishHandler } from "../functions/api/supervisor/tournaments/[id]/draw/publish.ts";
import { onRequestPost as voidDrawHandler } from "../functions/api/supervisor/tournaments/[id]/draw/void.ts";
import {
  onRequestPost as addRefereeHandler,
  onRequestGet as listRefereesHandler,
} from "../functions/api/supervisor/tournaments/[id]/referees.ts";
import { onRequestPost as removeRefereeHandler } from "../functions/api/supervisor/tournaments/[id]/referees/remove.ts";
import { onRequestPost as overrideHandler } from "../functions/api/supervisor/tournaments/[id]/fixtures/[fixtureId]/referee.ts";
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

function seedAll(db: Db) {
  const supervisor = db.seedUser({
    studentId: sid(301),
    name: "Supervisor",
    gender: "female",
    role: "supervisor",
  });
  const players = [101, 102, 103, 104, 105, 106].map((n) =>
    db.seedUser({ studentId: sid(n), name: `Player ${n}`, gender: "male" }),
  );
  const refs = [
    db.seedUser({ studentId: sid(201), name: "Ref One", gender: "female" }),
    db.seedUser({ studentId: sid(202), name: "Ref Two", gender: "female" }),
    db.seedUser({ studentId: sid(203), name: "Ref Three", gender: "female" }),
  ];
  return { supervisor, players, refs };
}

type Players = ReturnType<typeof seedAll>;

async function closedTournament(db: Db, players: Players, entryCount = 6) {
  const created = await call(
    createHandler,
    db,
    await jsonPost(players.supervisor, "http://localhost/api/supervisor/tournaments", {
      title: "Spring Open",
      startsOn: "2027-03-10",
      endsOn: "2027-03-12",
      announcement: "",
      venue: "Hall",
      categories: [{ category: "mens_singles" }],
    }),
  );
  assert.equal(created.status, 201);
  const tournamentId = ((await created.json()) as { tournament: { id: number } }).tournament.id;

  const opened = await call(
    openHandler,
    db,
    await authed(players.supervisor, {
      url: `http://localhost/api/supervisor/tournaments/${tournamentId}/registration/open`,
      method: "POST",
    }),
    { id: String(tournamentId) },
  );
  assert.equal(opened.status, 200);

  for (const player of players.players.slice(0, entryCount)) {
    const registered = await call(
      registerHandler,
      db,
      await jsonPost(player, `http://localhost/api/tournaments/${tournamentId}/register`, {
        category: "mens_singles",
      }),
      { id: String(tournamentId) },
    );
    assert.equal(registered.status, 201);
  }

  const closed = await call(
    closeHandler,
    db,
    await authed(players.supervisor, {
      url: `http://localhost/api/supervisor/tournaments/${tournamentId}/registration/close`,
      method: "POST",
    }),
    { id: String(tournamentId) },
  );
  assert.equal(closed.status, 200);
  return tournamentId;
}

async function addReferee(db: Db, players: Players, tournamentId: number, ref: SeededUser) {
  return call(
    addRefereeHandler,
    db,
    await jsonPost(
      players.supervisor,
      `http://localhost/api/supervisor/tournaments/${tournamentId}/referees`,
      { studentId: ref.student_id },
    ),
    { id: String(tournamentId) },
  );
}

async function generate(db: Db, players: Players, tournamentId: number, seed: number) {
  return call(
    generateHandler,
    db,
    await jsonPost(
      players.supervisor,
      `http://localhost/api/supervisor/tournaments/${tournamentId}/draw/generate`,
      { seed },
    ),
    { id: String(tournamentId) },
  );
}

async function publish(db: Db, players: Players, tournamentId: number) {
  return call(
    publishHandler,
    db,
    await jsonPost(
      players.supervisor,
      `http://localhost/api/supervisor/tournaments/${tournamentId}/draw/publish`,
      {},
    ),
    { id: String(tournamentId) },
  );
}

function fixtureRows(db: Db, tournamentId: number) {
  return db.db
    .prepare(
      "SELECT id, round_no, round_label, position, is_third_place, format, status, court, estimated_start, slot_minutes, referee_id, team1_source_fixture_id, team2_source_fixture_id FROM fixtures WHERE tournament_id = ? ORDER BY round_no ASC, position ASC, is_third_place ASC",
    )
    .all(tournamentId) as unknown as {
    id: number;
    round_no: number;
    round_label: string;
    position: number;
    is_third_place: number;
    format: string;
    status: string;
    court: number | null;
    estimated_start: string | null;
    slot_minutes: number | null;
    referee_id: number | null;
    team1_source_fixture_id: number | null;
    team2_source_fixture_id: number | null;
  }[];
}

test("generate creates a correct 6-player bracket; seeded shuffle is reproducible across DBs", async () => {
  async function roundOnePairings() {
    const db = createTestDb();
    const players = seedAll(db);
    const tournamentId = await closedTournament(db, players, 6);
    const generated = await generate(db, players, tournamentId, 42);
    assert.equal(generated.status, 200);
    const rows = fixtureRows(db, tournamentId);
    const round1 = rows
      .filter((f) => f.round_no === 1)
      .map((f) =>
        (
          db.db
            .prepare(
              "SELECT user_id, team FROM fixture_participants WHERE fixture_id = ? ORDER BY team ASC, rowid ASC",
            )
            .all(f.id) as unknown as { user_id: number; team: number }[]
        ).map((p) => `${p.team}:${p.user_id}`),
      );
    return { rows, round1 };
  }

  const first = await roundOnePairings();
  const second = await roundOnePairings();
  assert.deepEqual(second.round1, first.round1);

  // 6 entries: 2 played R1 matches, 2 semis, final, 3rd-place = 6 fixtures.
  assert.equal(first.rows.length, 6);
  assert.equal(first.rows.filter((f) => f.is_third_place === 1).length, 1);
  const final = first.rows.find((f) => f.round_label === "Final")!;
  assert.equal(final.format, "best_of_3");
  assert.ok(final.team1_source_fixture_id !== null);
  assert.ok(final.team2_source_fixture_id !== null);
});

test("publish schedules, assigns every referee, audits; republish conflicts", async () => {
  const db = createTestDb();
  const players = seedAll(db);
  const tournamentId = await closedTournament(db, players, 6);
  assert.equal((await addReferee(db, players, tournamentId, players.refs[0])).status, 201);
  assert.equal((await addReferee(db, players, tournamentId, players.refs[1])).status, 201);
  assert.equal((await generate(db, players, tournamentId, 42)).status, 200);

  const published = await publish(db, players, tournamentId);
  assert.equal(published.status, 200);

  const rows = fixtureRows(db, tournamentId);
  assert.equal(rows.length, 6);
  for (const row of rows) {
    assert.ok(row.court !== null && row.court >= 1 && row.court <= 3, `court ${row.id}`);
    assert.ok(row.estimated_start !== null, `estimate ${row.id}`);
    assert.ok(row.referee_id !== null, `referee ${row.id}`);
    assert.equal(row.slot_minutes, row.format === "best_of_3" ? 65 : 25);
  }

  const assignmentRows = db.db
    .prepare("SELECT COUNT(*) AS n FROM referee_assignments WHERE source = 'system'")
    .get() as unknown as { n: number };
  assert.equal(assignmentRows.n, 6);

  const audit = db.db
    .prepare("SELECT action FROM audit_log WHERE action = 'draw.publish'")
    .all() as unknown as unknown[];
  assert.equal(audit.length, 1);

  const notified = db.db
    .prepare(
      "SELECT COUNT(*) AS n FROM notifications WHERE type = 'tournament_draw_published' AND user_id = ?",
    )
    .get(players.players[0].id) as unknown as { n: number };
  assert.equal(notified.n, 1);

  assert.equal((await publish(db, players, tournamentId)).status, 409);
});

test("publish refuses when referees are insufficient and leaves the draw unpublished", async () => {
  const db = createTestDb();
  const players = seedAll(db);
  const tournamentId = await closedTournament(db, players, 4);
  assert.equal((await generate(db, players, tournamentId, 7)).status, 200);

  const published = await publish(db, players, tournamentId);
  assert.equal(published.status, 409);

  const row = db.db
    .prepare("SELECT status FROM tournaments WHERE id = ?")
    .get(tournamentId) as unknown as { status: string };
  assert.equal(row.status, "drawn");
  const scheduled = fixtureRows(db, tournamentId).some((f) => f.court !== null);
  assert.equal(scheduled, false);
});

test("void draw (pre-start) clears fixtures, reopens regeneration, and audits with reason", async () => {
  const db = createTestDb();
  const players = seedAll(db);
  const tournamentId = await closedTournament(db, players, 6);
  assert.equal((await addReferee(db, players, tournamentId, players.refs[0])).status, 201);
  assert.equal((await addReferee(db, players, tournamentId, players.refs[1])).status, 201);
  assert.equal((await generate(db, players, tournamentId, 42)).status, 200);
  assert.equal((await publish(db, players, tournamentId)).status, 200);

  // Reason is mandatory.
  const noReason = await call(
    voidDrawHandler,
    db,
    await jsonPost(
      players.supervisor,
      `http://localhost/api/supervisor/tournaments/${tournamentId}/draw/void`,
      {},
    ),
    { id: String(tournamentId) },
  );
  assert.equal(noReason.status, 400);

  const voided = await call(
    voidDrawHandler,
    db,
    await jsonPost(
      players.supervisor,
      `http://localhost/api/supervisor/tournaments/${tournamentId}/draw/void`,
      { reason: "court unavailable" },
    ),
    { id: String(tournamentId) },
  );
  assert.equal(voided.status, 200);
  assert.equal(fixtureRows(db, tournamentId).length, 0);

  const row = db.db
    .prepare("SELECT status, draw_seed FROM tournaments WHERE id = ?")
    .get(tournamentId) as unknown as { status: string; draw_seed: number | null };
  assert.equal(row.status, "closed");
  assert.equal(row.draw_seed, null);

  const audit = db.db
    .prepare("SELECT reason FROM audit_log WHERE action = 'draw.void'")
    .all() as unknown as { reason: string }[];
  assert.deepEqual(
    audit.map((a) => a.reason),
    ["court unavailable"],
  );

  // Regeneration works after voiding.
  assert.equal((await generate(db, players, tournamentId, 43)).status, 200);
  assert.ok(fixtureRows(db, tournamentId).length > 0);
});

test("roster add/list/remove with duplicate and unknown handling", async () => {
  const db = createTestDb();
  const players = seedAll(db);
  const tournamentId = await closedTournament(db, players, 4);
  const ref = players.refs[0];

  assert.equal((await addReferee(db, players, tournamentId, ref)).status, 201);
  assert.equal((await addReferee(db, players, tournamentId, ref)).status, 409);

  const unknown = await call(
    addRefereeHandler,
    db,
    await jsonPost(
      players.supervisor,
      `http://localhost/api/supervisor/tournaments/${tournamentId}/referees`,
      { studentId: sid(999) },
    ),
    { id: String(tournamentId) },
  );
  assert.equal(unknown.status, 400);

  const list = await call(
    listRefereesHandler,
    db,
    await authed(players.supervisor, {
      url: `http://localhost/api/supervisor/tournaments/${tournamentId}/referees`,
    }),
    { id: String(tournamentId) },
  );
  assert.equal(list.status, 200);
  const listBody = (await list.json()) as { referees: { id: number }[] };
  assert.deepEqual(
    listBody.referees.map((r) => r.id),
    [ref.id],
  );

  const removed = await call(
    removeRefereeHandler,
    db,
    await jsonPost(
      players.supervisor,
      `http://localhost/api/supervisor/tournaments/${tournamentId}/referees/remove`,
      { studentId: ref.student_id },
    ),
    { id: String(tournamentId) },
  );
  assert.equal(removed.status, 200);
  const listAfter = (await removed.json()) as { referees: unknown[] };
  assert.equal(listAfter.referees.length, 0);

  const removedAgain = await call(
    removeRefereeHandler,
    db,
    await jsonPost(
      players.supervisor,
      `http://localhost/api/supervisor/tournaments/${tournamentId}/referees/remove`,
      { studentId: ref.student_id },
    ),
    { id: String(tournamentId) },
  );
  assert.equal(removedAgain.status, 404);
});

test("referee override: roster/non-participant checks, history + audit rows", async () => {
  const db = createTestDb();
  const players = seedAll(db);
  const tournamentId = await closedTournament(db, players, 4);
  for (const ref of players.refs) {
    assert.equal((await addReferee(db, players, tournamentId, ref)).status, 201);
  }
  assert.equal((await generate(db, players, tournamentId, 42)).status, 200);
  assert.equal((await publish(db, players, tournamentId)).status, 200);

  const fixture = fixtureRows(db, tournamentId)[0];
  const participants = db.db
    .prepare("SELECT user_id FROM fixture_participants WHERE fixture_id = ?")
    .all(fixture.id) as unknown as { user_id: number }[];
  const participant = players.players.find((p) => p.id === participants[0].user_id)!;
  // A roster referee not already assigned to an overlapping (same-start) fixture.
  const rowsNow = fixtureRows(db, tournamentId);
  const busyAtStart = new Set(
    rowsNow
      .filter((f) => f.estimated_start === fixture.estimated_start)
      .map((f) => f.referee_id),
  );
  const spareRef = players.refs.find((r) => !busyAtStart.has(r.id))!;

  const override = async (user: SeededUser, studentId: string) =>
    call(
      overrideHandler,
      db,
      await jsonPost(
        user,
        `http://localhost/api/supervisor/tournaments/${tournamentId}/fixtures/${fixture.id}/referee`,
        { studentId },
      ),
      { id: String(tournamentId), fixtureId: String(fixture.id) },
    );

  // Participant cannot referee their own fixture.
  assert.equal((await override(players.supervisor, participant.student_id)).status, 400);
  // Non-supervisor cannot override.
  assert.equal((await override(players.players[0], spareRef.student_id)).status, 403);

  const ok = await override(players.supervisor, spareRef.student_id);
  assert.equal(ok.status, 200);

  const history = db.db
    .prepare(
      "SELECT source FROM referee_assignments WHERE fixture_id = ? ORDER BY id ASC",
    )
    .all(fixture.id) as unknown as { source: string }[];
  assert.deepEqual(
    history.map((h) => h.source),
    ["system", "override"],
  );
  const audit = db.db
    .prepare("SELECT action FROM audit_log WHERE action = 'referee.override'")
    .all() as unknown as unknown[];
  assert.equal(audit.length, 1);
});
