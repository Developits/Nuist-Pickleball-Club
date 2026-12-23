import assert from "node:assert/strict";
import test from "node:test";
import { onRequestPost as internalHandler } from "../functions/api/internal/season-rollover.ts";
import { onRequestPost as supervisorHandler } from "../functions/api/supervisor/seasons/rollover.ts";
import { signSessionToken } from "../functions/lib/session.ts";
import { previousSeasonPeriod, seasonPeriodForInstant } from "../src/lib/season.ts";
import { createTestDb, TEST_SECRET, type SeededUser } from "./fakeD1.ts";

type Handler = (ctx: unknown) => Promise<Response>;
type Db = ReturnType<typeof createTestDb>;

async function authed(user: SeededUser) {
  const token = await signSessionToken({ id: user.id, role: user.role }, TEST_SECRET);
  return new Request("http://localhost/api/supervisor/seasons/rollover", {
    method: "POST",
    headers: { Cookie: `session=${token}` },
  });
}

function seedStaleSeason(db: Db) {
  const current = seasonPeriodForInstant(new Date());
  const prev = previousSeasonPeriod(current);
  const run = db.db.prepare(
    "INSERT INTO seasons (label, starts_on, ends_on, is_current) VALUES (?, ?, ?, 1) RETURNING id",
  );
  const row = run.get(prev.label, prev.startsOn, prev.endsOn) as unknown as {
    id: number;
  };
  // Ratings must reference real users (FK enforced since migration 0015).
  const u1 = db.seedUser({ studentId: "202600000101", name: "Rated One", gender: "male" });
  const u2 = db.seedUser({ studentId: "202600000102", name: "Rated Two", gender: "male" });
  db.db
    .prepare(
      "INSERT INTO ratings (user_id, season_id, category, rating, matches, wins, losses) VALUES (?, ?, 'mens_singles', 1600, 9, 6, 3)",
    )
    .run(u1.id, row.id);
  db.db
    .prepare(
      "INSERT INTO ratings (user_id, season_id, category, rating, matches, wins, losses) VALUES (?, ?, 'mens_singles', 1400, 9, 3, 6)",
    )
    .run(u2.id, row.id);
  return { current, prev, seasonId: row.id };
}

test("supervisor rollover archives the stale season once and activates the current period", async () => {
  const db = createTestDb();
  const supervisor = db.seedUser({
    studentId: "202600000301",
    name: "Supervisor",
    gender: "female",
    role: "supervisor",
  });
  const seeded = seedStaleSeason(db);

  const handler = supervisorHandler as unknown as Handler;
  const response = await handler({
    request: await authed(supervisor),
    env: { DB: db.DB, JWT_SECRET: TEST_SECRET },
    params: {},
  });
  assert.equal(response.status, 200);
  const body = (await response.json()) as {
    season: { starts_on: string; is_current: number };
    archivedSeason: { label: string } | null;
    archivedRatings: number;
  };
  assert.equal(body.season.starts_on, seeded.current.startsOn);
  assert.equal(body.season.is_current, 1);
  assert.equal(body.archivedSeason?.label, seeded.prev.label);
  assert.equal(body.archivedRatings, 2);

  const archive = db.db
    .prepare("SELECT COUNT(*) AS n FROM season_archive")
    .get() as unknown as { n: number };
  assert.equal(archive.n, 2);
  const audit = db.db
    .prepare("SELECT action, actor_student_id FROM audit_log WHERE action = 'season.rollover'")
    .all() as unknown as { actor_student_id: string }[];
  assert.equal(audit.length, 1);
  assert.equal(audit[0].actor_student_id, supervisor.student_id);

  // Second call is a no-op (already current), no duplicate archive/audit.
  const again = await handler({
    request: await authed(supervisor),
    env: { DB: db.DB, JWT_SECRET: TEST_SECRET },
    params: {},
  });
  const againBody = (await again.json()) as {
    archivedSeason: unknown;
    archivedRatings: number;
  };
  assert.equal(againBody.archivedSeason, null);
  assert.equal(againBody.archivedRatings, 0);
});

test("internal rollover job: fail-closed secret, header check, then works", async () => {
  const db = createTestDb();
  seedStaleSeason(db);
  const handler = internalHandler as unknown as Handler;
  const call = (env: object, headers: Record<string, string> = {}) =>
    handler({
      request: new Request("http://localhost/api/internal/season-rollover", {
        method: "POST",
        headers,
      }),
      env,
      params: {},
    });

  // No secret configured -> fail closed 500.
  assert.equal((await call({ DB: db.DB })).status, 500);
  // Wrong/absent header -> 401.
  assert.equal(
    (await call({ DB: db.DB, ROLLOVER_SECRET: "s3cret-job-value" })).status,
    401,
  );
  assert.equal(
    (
      await call(
        { DB: db.DB, ROLLOVER_SECRET: "s3cret-job-value" },
        { "x-rollover-secret": "wrong" },
      )
    ).status,
    401,
  );
  // Correct header -> rollover happens, audit actor is system.
  const ok = await call(
    { DB: db.DB, ROLLOVER_SECRET: "s3cret-job-value" },
    { "x-rollover-secret": "s3cret-job-value" },
  );
  assert.equal(ok.status, 200);
  const audit = db.db
    .prepare("SELECT actor_student_id FROM audit_log WHERE action = 'season.rollover'")
    .all() as unknown as { actor_student_id: string }[];
  assert.deepEqual(
    audit.map((a) => a.actor_student_id),
    ["system"],
  );
});

test("supervisor rollover rejects players", async () => {
  const db = createTestDb();
  const player = db.seedUser({
    studentId: "202600000101",
    name: "Player",
    gender: "male",
  });
  const handler = supervisorHandler as unknown as Handler;
  const response = await handler({
    request: await authed(player),
    env: { DB: db.DB, JWT_SECRET: TEST_SECRET },
    params: {},
  });
  assert.equal(response.status, 403);
});
