import assert from "node:assert/strict";
import test from "node:test";
import {
  resolveCurrentSeason,
  type SeasonRow,
} from "../functions/lib/seasons.ts";

const FALL_2026: SeasonRow = {
  id: 1,
  label: "2026\u20132027 Fall",
  starts_on: "2026-09-01",
  ends_on: "2027-02-28",
  is_current: 1,
  created_at: "2026-09-01 00:00:00",
};

const SPRING_2027: SeasonRow = {
  id: 2,
  label: "2027 Spring",
  starts_on: "2027-03-01",
  ends_on: "2027-08-31",
  is_current: 1,
  created_at: "2027-03-01 00:00:00",
};

interface FakeStatement {
  sql: string;
  params: unknown[];
  bind: (...params: unknown[]) => FakeStatement;
  first: () => Promise<unknown>;
}

function fakeDb(options: {
  current?: SeasonRow | null;
  targetPre?: SeasonRow | null;
  targetPost?: SeasonRow;
  archiveChanges?: number;
} = {}) {
  const current = options.current === undefined ? FALL_2026 : options.current;
  const targetPre = options.targetPre ?? null;
  const targetPost = options.targetPost ?? SPRING_2027;
  let startsOnSelects = 0;
  const batches: { sql: string; params: unknown[] }[][] = [];

  const DB = {
    prepare(sql: string): FakeStatement {
      const statement: FakeStatement = {
        sql,
        params: [],
        bind(...params: unknown[]) {
          statement.params = params;
          return statement;
        },
        async first() {
          if (sql.includes("is_current = 1")) return current;
          if (sql.includes("starts_on = ?")) {
            startsOnSelects += 1;
            return startsOnSelects === 1 ? targetPre : targetPost;
          }
          return null;
        },
      };
      return statement;
    },
    async batch(statements: FakeStatement[]) {
      batches.push(statements.map((s) => ({ sql: s.sql, params: s.params })));
      return statements.map((_, i) => ({
        meta: { changes: i === 1 ? (options.archiveChanges ?? 0) : 1 },
      }));
    },
  };

  return { DB, batches };
}

const DEC_2026 = new Date("2026-12-11T15:00:00Z");
const MAR_2027 = new Date("2027-03-05T12:00:00Z");

test("already-current season is returned without writes", async () => {
  const db = fakeDb();
  const result = await resolveCurrentSeason({ DB: db.DB }, DEC_2026);
  assert.equal(result.season.id, FALL_2026.id);
  assert.equal(result.archivedSeason, null);
  assert.equal(result.archivedRatings, 0);
  assert.equal(db.batches.length, 0);
});

test("first initialization creates and activates the current period", async () => {
  const db = fakeDb({ current: null });
  const result = await resolveCurrentSeason({ DB: db.DB }, MAR_2027);
  assert.equal(result.season.starts_on, "2027-03-01");
  assert.equal(result.archivedSeason, null);
  assert.equal(db.batches.length, 1);
  assert.equal(db.batches[0].length, 1);
  assert.match(db.batches[0][0].sql, /INSERT INTO seasons/);
  assert.deepEqual(db.batches[0][0].params, [
    "2027 Spring",
    "2027-03-01",
    "2027-08-31",
  ]);
});

test("no current row but pre-seeded target is just activated", async () => {
  const db = fakeDb({
    current: null,
    targetPre: { ...SPRING_2027, is_current: 0 },
  });
  const result = await resolveCurrentSeason({ DB: db.DB }, MAR_2027);
  assert.equal(result.season.is_current, 1);
  assert.match(db.batches[0][0].sql, /UPDATE seasons SET is_current = 1/);
  assert.deepEqual(db.batches[0][0].params, [SPRING_2027.id]);
});

test("rollover archives ratings and activates the new season in one batch", async () => {
  const db = fakeDb({ archiveChanges: 3 });
  const result = await resolveCurrentSeason({ DB: db.DB }, MAR_2027);

  assert.equal(result.season.starts_on, "2027-03-01");
  assert.equal(result.archivedSeason?.id, FALL_2026.id);
  assert.equal(result.archivedRatings, 3);

  assert.equal(db.batches.length, 1);
  const [clear, archive, activate] = db.batches[0];
  assert.match(clear.sql, /UPDATE seasons SET is_current = 0/);
  assert.deepEqual(clear.params, [FALL_2026.id]);
  assert.match(archive.sql, /INSERT INTO season_archive/);
  assert.match(archive.sql, /SELECT .* FROM ratings WHERE season_id = \?/);
  assert.match(archive.sql, /ON CONFLICT.*DO NOTHING/);
  assert.deepEqual(archive.params, [FALL_2026.id]);
  assert.match(activate.sql, /INSERT INTO seasons/);
  assert.deepEqual(activate.params, [
    "2027 Spring",
    "2027-03-01",
    "2027-08-31",
  ]);
});

test("rollover with a pre-seeded target updates it instead of inserting", async () => {
  const db = fakeDb({
    targetPre: { ...SPRING_2027, is_current: 0 },
    archiveChanges: 0,
  });
  const result = await resolveCurrentSeason({ DB: db.DB }, MAR_2027);
  assert.equal(db.batches[0].length, 3);
  assert.match(db.batches[0][2].sql, /UPDATE seasons SET is_current = 1/);
  assert.deepEqual(db.batches[0][2].params, [SPRING_2027.id]);
  assert.equal(result.archivedRatings, 0);
});
