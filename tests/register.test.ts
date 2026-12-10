import assert from "node:assert/strict";
import test from "node:test";
import {
  onRequestPost,
  validateRegisterBody,
} from "../functions/api/auth/register.ts";

interface RecordedStatement {
  sql: string;
  params: unknown[];
}

function fakeDb(options: { failUnique?: boolean } = {}) {
  const recorded: RecordedStatement[] = [];
  const DB = {
    prepare(sql: string) {
      return {
        bind(...params: unknown[]) {
          recorded.push({ sql, params });
          return {
            async run() {
              if (options.failUnique) {
                throw new Error(
                  "D1_ERROR: UNIQUE constraint failed: users.student_id",
                );
              }
              return { meta: { last_row_id: 42 } };
            },
          };
        },
      };
    },
  };
  return { DB, recorded };
}

type PostHandler = (ctx: unknown) => Promise<Response>;

async function post(body: unknown, db: ReturnType<typeof fakeDb>) {
  const request = new Request("http://localhost/api/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const handler = onRequestPost as unknown as PostHandler;
  return handler({ request, env: { DB: db.DB } });
}

const VALID = {
  student_id: "202600000099",
  name: "  Local Player  ",
  gender: "female",
  password: "correct-horse-1",
};

test("validateRegisterBody accepts and normalizes a valid body", () => {
  const result = validateRegisterBody(VALID);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.data.name, "Local Player");
    assert.equal(result.data.gender, "female");
  }
});

test("validateRegisterBody rejects malformed inputs", () => {
  const cases: unknown[] = [
    null,
    [],
    "nope",
    { ...VALID, student_id: "123" },
    { ...VALID, student_id: "189900000001" },
    { ...VALID, name: "   " },
    { ...VALID, name: "x".repeat(101) },
    { ...VALID, gender: "other" },
    { ...VALID, password: "short7!" },
    { ...VALID, password: "x".repeat(73) },
    { ...VALID, role: "supervisor" },
    { student_id: VALID.student_id, name: "No Password", gender: "male" },
  ];
  for (const body of cases) {
    assert.equal(validateRegisterBody(body).ok, false, JSON.stringify(body));
  }
});

test("valid registration returns 201 player, hashes password, inserts safely", async () => {
  const db = fakeDb();
  const response = await post(VALID, db);

  assert.equal(response.status, 201);
  const text = await response.text();
  assert.equal(text.includes("correct-horse-1"), false);
  assert.equal(text.includes("password_hash"), false);

  const body = JSON.parse(text) as {
    user: Record<string, unknown>;
  };
  assert.equal(body.user.id, 42);
  assert.equal(body.user.student_id, VALID.student_id);
  assert.equal(body.user.name, "Local Player");
  assert.equal(body.user.role, "player");
  assert.equal(body.user.status, "active");

  assert.equal(db.recorded.length, 1);
  const [{ sql, params }] = db.recorded;
  assert.match(sql, /INSERT INTO users/);
  assert.match(sql, /'player'/);
  const hash = params[3];
  assert.equal(typeof hash, "string");
  assert.match(hash as string, /^\$2[aby]\$/);
  assert.notEqual(hash, VALID.password);
  assert.equal(params.includes(VALID.password), false);
});

test("invalid registrations return 400 and never touch the DB", async () => {
  const db = fakeDb();

  const badId = await post({ ...VALID, student_id: "123" }, db);
  assert.equal(badId.status, 400);

  const escalation = await post({ ...VALID, role: "supervisor" }, db);
  assert.equal(escalation.status, 400);

  const malformed = await post("{not json", db);
  assert.equal(malformed.status, 400);

  const arrayBody = await post([], db);
  assert.equal(arrayBody.status, 400);

  assert.equal(db.recorded.length, 0);
});

test("duplicate student_id maps the UNIQUE constraint to a generic 409", async () => {
  const db = fakeDb({ failUnique: true });
  const response = await post(VALID, db);

  assert.equal(response.status, 409);
  const text = await response.text();
  assert.equal(text.includes("UNIQUE"), false);
  const body = JSON.parse(text) as { error: string };
  assert.equal(body.error, "conflict");
});
