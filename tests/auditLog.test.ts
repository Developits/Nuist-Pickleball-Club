import assert from "node:assert/strict";
import test from "node:test";
import { onRequestGet as auditHandler } from "../functions/api/supervisor/audit-log.ts";
import { signSessionToken } from "../functions/lib/session.ts";
import { createTestDb, TEST_SECRET, type SeededUser } from "./fakeD1.ts";

type Db = ReturnType<typeof createTestDb>;

async function authed(user: SeededUser, url: string) {
  const token = await signSessionToken({ id: user.id, role: user.role }, TEST_SECRET);
  return new Request(url, { headers: { Cookie: `session=${token}` } });
}

function insertAudit(db: Db, actorStudentId: string, action: string, target: string) {
  db.db
    .prepare(
      "INSERT INTO audit_log (actor_id, actor_student_id, action, target_id, target_student_id, reason, created_at) VALUES (1, ?, ?, 1, ?, NULL, '2026-01-01T00:00:00.000Z')",
    )
    .run(actorStudentId, action, target);
}

test("audit log: supervisor lists newest-first and filters by action", async () => {
  const db = createTestDb();
  const supervisor = db.seedUser({
    studentId: "202600000301",
    name: "Supervisor",
    gender: "female",
    role: "supervisor",
  });
  insertAudit(db, supervisor.student_id, "user.ban", "202600000101");
  insertAudit(db, supervisor.student_id, "match.void", "match:7");
  insertAudit(db, supervisor.student_id, "draw.publish", "tournament:3");

  const all = await auditHandler({
    request: await authed(supervisor, "http://localhost/api/supervisor/audit-log"),
    env: { DB: db.DB, JWT_SECRET: TEST_SECRET },
    params: {},
  } as never);
  assert.equal(all.status, 200);
  const allBody = (await all.json()) as { entries: { action: string }[] };
  assert.deepEqual(
    allBody.entries.map((e) => e.action),
    ["draw.publish", "match.void", "user.ban"],
  );

  const handler = auditHandler as unknown as (ctx: unknown) => Promise<Response>;
  const filtered = await handler({
    request: await authed(
      supervisor,
      "http://localhost/api/supervisor/audit-log?action=match.void",
    ),
    env: { DB: db.DB, JWT_SECRET: TEST_SECRET },
    params: {},
  });
  const filteredBody = (await filtered.json()) as { entries: unknown[] };
  assert.equal(filteredBody.entries.length, 1);

  const badLimit = await handler({
    request: await authed(
      supervisor,
      "http://localhost/api/supervisor/audit-log?limit=0",
    ),
    env: { DB: db.DB, JWT_SECRET: TEST_SECRET },
    params: {},
  });
  assert.equal(badLimit.status, 400);
});

test("audit log: players and guests are rejected", async () => {
  const db = createTestDb();
  const player = db.seedUser({
    studentId: "202600000101",
    name: "Player",
    gender: "male",
  });
  const handler = auditHandler as unknown as (ctx: unknown) => Promise<Response>;

  const asPlayer = await handler({
    request: await authed(player, "http://localhost/api/supervisor/audit-log"),
    env: { DB: db.DB, JWT_SECRET: TEST_SECRET },
    params: {},
  });
  assert.equal(asPlayer.status, 403);

  const asGuest = await handler({
    request: new Request("http://localhost/api/supervisor/audit-log"),
    env: { DB: db.DB, JWT_SECRET: TEST_SECRET },
    params: {},
  });
  assert.equal(asGuest.status, 401);
});
