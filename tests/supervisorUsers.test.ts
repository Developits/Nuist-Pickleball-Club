import assert from "node:assert/strict";
import test from "node:test";
import { onRequestGet as listHandler } from "../functions/api/supervisor/users.ts";
import { onRequestPost as banHandler } from "../functions/api/supervisor/users/ban.ts";
import { onRequestPost as promoteHandler } from "../functions/api/supervisor/users/promote.ts";
import { onRequestPost as removeHandler } from "../functions/api/supervisor/users/remove.ts";
import { onRequestPost as unbanHandler } from "../functions/api/supervisor/users/unban.ts";
import type { SupervisorUserSummary } from "../functions/lib/supervisorUsers.ts";
import { signSessionToken } from "../functions/lib/session.ts";

// Clearly-fake unit-test secret (not a real credential).
const TEST_SECRET = "test-secret-for-unit-tests-only-0123456789";

const ACTOR: SupervisorUserSummary = {
  id: 1,
  student_id: "202600000001",
  name: "Supervisor One",
  gender: "female",
  role: "supervisor",
  status: "active",
  created_at: "2026-01-01 00:00:00",
};

const TARGET: SupervisorUserSummary = {
  id: 2,
  student_id: "202600000099",
  name: "Local Player",
  gender: "female",
  role: "player",
  status: "active",
  created_at: "2026-01-02 00:00:00",
};

interface FakeStatement {
  sql: string;
  params: unknown[];
  bind: (...params: unknown[]) => FakeStatement;
  first: () => Promise<unknown>;
  all: () => Promise<{ results: unknown[] }>;
  run: () => Promise<{ meta: { changes: number } }>;
}

function fakeDb(options: {
  actor?: SupervisorUserSummary;
  target?: SupervisorUserSummary | null;
  listRows?: SupervisorUserSummary[];
} = {}) {
  const actor = options.actor ?? ACTOR;
  const target = options.target === undefined ? TARGET : options.target;
  const listRows = options.listRows ?? [ACTOR, TARGET];
  const calls: { sql: string; params: unknown[] }[] = [];
  const batches: { sql: string; params: unknown[] }[][] = [];

  const DB = {
    prepare(sql: string): FakeStatement {
      const statement: FakeStatement = {
        sql,
        params: [],
        bind(...params: unknown[]) {
          statement.params = params;
          calls.push({ sql, params });
          return statement;
        },
        async first() {
          if (sql.includes("WHERE id = ?")) return actor;
          if (sql.includes("WHERE student_id = ?")) return target;
          return null;
        },
        async all() {
          return { results: listRows };
        },
        async run() {
          return { meta: { changes: 1 } };
        },
      };
      return statement;
    },
    async batch(statements: FakeStatement[]) {
      batches.push(
        statements.map((s) => ({ sql: s.sql, params: s.params })),
      );
      return statements.map(() => ({ meta: { changes: 1 } }));
    },
  };

  return { DB, calls, batches };
}

type Handler = (ctx: unknown) => Promise<Response>;

async function authedRequest(
  claimRole: string,
  init: RequestInit & { url?: string } = {},
): Promise<Request> {
  const token = await signSessionToken({ id: ACTOR.id, role: claimRole }, TEST_SECRET);
  return new Request(init.url ?? "http://localhost/api/supervisor/users", {
    method: init.method ?? "GET",
    headers: { Cookie: `session=${token}`, ...(init.headers ?? {}) },
    body: init.body,
  });
}

async function callList(
  db: ReturnType<typeof fakeDb>,
  request: Request,
): Promise<Response> {
  const handler = listHandler as unknown as Handler;
  return handler({ request, env: { DB: db.DB, JWT_SECRET: TEST_SECRET } });
}

async function callAction(
  handlerFn: unknown,
  db: ReturnType<typeof fakeDb>,
  body: unknown,
  claimRole = "player", // stale claim on purpose: DB role must win
): Promise<Response> {
  const request = await authedRequest(claimRole, {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const handler = handlerFn as Handler;
  return handler({ request, env: { DB: db.DB, JWT_SECRET: TEST_SECRET } });
}

const TARGET_BODY = { student_id: TARGET.student_id };

test("list: supervisor (per DB) can list; defaults and search binding are safe", async () => {
  const db = fakeDb();
  const response = await callList(db, await authedRequest("player"));
  assert.equal(response.status, 200);
  const body = (await response.json()) as { users: unknown[] };
  assert.equal(body.users.length, 2);
  const listCall = db.calls.at(-1);
  assert.deepEqual(listCall?.params, [50, 0]);

  const searchDb = fakeDb();
  const searchRequest = await authedRequest("supervisor", {
    url: `http://localhost/api/supervisor/users?search=${encodeURIComponent("20%_x")}&limit=5&offset=10`,
  });
  const searchResponse = await callList(searchDb, searchRequest);
  assert.equal(searchResponse.status, 200);
  const searchCall = searchDb.calls.at(-1);
  assert.deepEqual(searchCall?.params, ["20\\%\\_x%", "%20\\%\\_x%", 5, 10]);
});

test("list: invalid paging is 400, player actor is 403", async () => {
  const db = fakeDb();
  const badLimit = await callList(
    db,
    await authedRequest("supervisor", {
      url: "http://localhost/api/supervisor/users?limit=0",
    }),
  );
  assert.equal(badLimit.status, 400);

  const playerDb = fakeDb({ actor: { ...ACTOR, role: "player" } });
  const forbidden = await callList(playerDb, await authedRequest("supervisor"));
  assert.equal(forbidden.status, 403);
});

test("ban: applies + audits atomically with reason trimmed", async () => {
  const db = fakeDb();
  const response = await callAction(banHandler, db, {
    ...TARGET_BODY,
    reason: "  repeated abuse  ",
  });
  assert.equal(response.status, 200);
  const body = (await response.json()) as { user: SupervisorUserSummary };
  assert.equal(body.user.status, "banned");

  assert.equal(db.batches.length, 1);
  const [mutation, audit] = db.batches[0];
  assert.match(mutation.sql, /SET status = 'banned'/);
  assert.deepEqual(mutation.params, [TARGET.id]);
  assert.match(audit.sql, /INSERT INTO audit_log/);
  assert.deepEqual(audit.params, [
    ACTOR.id,
    ACTOR.student_id,
    "user.ban",
    TARGET.id,
    TARGET.student_id,
    "repeated abuse",
  ]);
});

test("ban: self-ban is 403, already-banned is idempotent 200 without audit", async () => {
  const selfDb = fakeDb({ target: ACTOR });
  const self = await callAction(banHandler, selfDb, {
    student_id: ACTOR.student_id,
  });
  assert.equal(self.status, 403);
  assert.equal(selfDb.batches.length, 0);

  const bannedDb = fakeDb({ target: { ...TARGET, status: "banned" } });
  const again = await callAction(banHandler, bannedDb, TARGET_BODY);
  assert.equal(again.status, 200);
  assert.equal(bannedDb.batches.length, 0);
});

test("unban: reactivates a banned user with audit; active user is unchanged", async () => {
  const db = fakeDb({ target: { ...TARGET, status: "banned" } });
  const response = await callAction(unbanHandler, db, TARGET_BODY);
  assert.equal(response.status, 200);
  const body = (await response.json()) as { user: SupervisorUserSummary };
  assert.equal(body.user.status, "active");
  assert.equal(db.batches[0][1].params[2], "user.unban");

  const activeDb = fakeDb();
  assert.equal((await callAction(unbanHandler, activeDb, TARGET_BODY)).status, 200);
  assert.equal(activeDb.batches.length, 0);
});

test("promote: active player promoted+audit, banned is 409, already supervisor unchanged", async () => {
  const db = fakeDb();
  const response = await callAction(promoteHandler, db, TARGET_BODY);
  assert.equal(response.status, 200);
  const body = (await response.json()) as { user: SupervisorUserSummary };
  assert.equal(body.user.role, "supervisor");
  assert.equal(db.batches[0][1].params[2], "user.promote");

  const bannedDb = fakeDb({ target: { ...TARGET, status: "banned" } });
  assert.equal((await callAction(promoteHandler, bannedDb, TARGET_BODY)).status, 409);
  assert.equal(bannedDb.batches.length, 0);

  const alreadyDb = fakeDb({ target: { ...TARGET, role: "supervisor" } });
  assert.equal((await callAction(promoteHandler, alreadyDb, TARGET_BODY)).status, 200);
  assert.equal(alreadyDb.batches.length, 0);
});

test("remove: player deleted+audit, supervisor and self removal are 403", async () => {
  const db = fakeDb();
  const response = await callAction(removeHandler, db, TARGET_BODY);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, removed: TARGET.student_id });
  assert.match(db.batches[0][0].sql, /DELETE FROM users/);
  assert.equal(db.batches[0][1].params[2], "user.remove");
  assert.equal(db.batches[0][1].params[4], TARGET.student_id);

  const supDb = fakeDb({ target: { ...TARGET, role: "supervisor" } });
  assert.equal((await callAction(removeHandler, supDb, TARGET_BODY)).status, 403);
  assert.equal(supDb.batches.length, 0);

  const selfDb = fakeDb({ target: ACTOR });
  assert.equal(
    (await callAction(removeHandler, selfDb, { student_id: ACTOR.student_id })).status,
    403,
  );
  assert.equal(selfDb.batches.length, 0);
});

test("unknown target is 404; player actor, bad bodies, and anonymous are rejected pre-mutation", async () => {
  const missingDb = fakeDb({ target: null });
  assert.equal((await callAction(banHandler, missingDb, TARGET_BODY)).status, 404);
  assert.equal(missingDb.batches.length, 0);

  const playerDb = fakeDb({ actor: { ...ACTOR, role: "player" } });
  assert.equal((await callAction(banHandler, playerDb, TARGET_BODY)).status, 403);
  assert.equal(playerDb.batches.length, 0);

  const db = fakeDb();
  assert.equal(
    (await callAction(banHandler, db, { student_id: "123" })).status,
    400,
  );
  assert.equal(
    (await callAction(banHandler, db, { ...TARGET_BODY, role: "supervisor" })).status,
    400,
  );
  assert.equal((await callAction(banHandler, db, "{not json")).status, 400);
  assert.equal(db.batches.length, 0);

  const handler = banHandler as unknown as Handler;
  const anonymous = await handler({
    request: new Request("http://localhost/api/supervisor/users/ban", {
      method: "POST",
      body: JSON.stringify(TARGET_BODY),
    }),
    env: { DB: db.DB, JWT_SECRET: TEST_SECRET },
  });
  assert.equal(anonymous.status, 401);
});
