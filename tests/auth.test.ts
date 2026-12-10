import assert from "node:assert/strict";
import test from "node:test";
import bcrypt from "bcryptjs";
import { SignJWT } from "jose";
import { onRequestPost as loginPost } from "../functions/api/auth/login.ts";
import { onRequestPost as logoutPost } from "../functions/api/auth/logout.ts";
import {
  clearSessionCookie,
  getSessionToken,
  requireJwtSecret,
  sessionCookie,
  signSessionToken,
  verifySessionToken,
} from "../functions/lib/session.ts";

// Clearly-fake unit-test secret (not a real credential).
const TEST_SECRET = "test-secret-for-unit-tests-only-0123456789";
const VALID_PASSWORD = "correct-horse-1";

interface UserRow {
  id: number;
  student_id: string;
  name: string;
  gender: string;
  password_hash: string;
  role: string;
  status: string;
}

const passwordHash = await bcrypt.hash(VALID_PASSWORD, 10);

function makeUser(overrides: Partial<UserRow> = {}): UserRow {
  return {
    id: 7,
    student_id: "202600000099",
    name: "Local Player",
    gender: "female",
    password_hash: passwordHash,
    role: "player",
    status: "active",
    ...overrides,
  };
}

function fakeDb(user: UserRow | null) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const DB = {
    prepare(sql: string) {
      calls.push({ sql, params: [] });
      return {
        bind(...params: unknown[]) {
          calls[calls.length - 1].params = params;
          return {
            async first() {
              return user;
            },
            async run() {
              return { meta: { last_row_id: 0 } };
            },
          };
        },
      };
    },
  };
  return { DB, calls };
}

type Handler = (ctx: unknown) => Promise<Response>;

async function login(body: unknown, db: ReturnType<typeof fakeDb>, env: object = {}) {
  const request = new Request("http://localhost/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const handler = loginPost as unknown as Handler;
  return handler({ request, env: { JWT_SECRET: TEST_SECRET, ...env, DB: db.DB } });
}

const VALID_LOGIN = { student_id: "202600000099", password: VALID_PASSWORD };

test("requireJwtSecret is fail-closed (missing/short throws, 32+ passes)", () => {
  assert.throws(() => requireJwtSecret({}), /at least 32/);
  assert.throws(() => requireJwtSecret({ JWT_SECRET: "x".repeat(31) }), /at least 32/);
  assert.equal(requireJwtSecret({ JWT_SECRET: "x".repeat(32) }).length, 32);
});

test("session token round-trips and rejects tamper/wrong-secret/expiry", async () => {
  const token = await signSessionToken({ id: 7, role: "player" }, TEST_SECRET);
  assert.deepEqual(await verifySessionToken(token, TEST_SECRET), {
    id: 7,
    role: "player",
  });

  // Flip a fully-significant signature character (not the last base64url
  // char, whose padding bits may decode to the same signature bytes).
  const flipIndex = token.length - 5;
  const tampered =
    token.slice(0, flipIndex) +
    (token[flipIndex] === "A" ? "B" : "A") +
    token.slice(flipIndex + 1);
  await assert.rejects(() => verifySessionToken(tampered, TEST_SECRET));
  await assert.rejects(() =>
    verifySessionToken(token, TEST_SECRET + "x"),
  );

  const expired = await new SignJWT({ role: "player" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("7")
    .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
    .setExpirationTime(Math.floor(Date.now() / 1000) - 3600)
    .sign(new TextEncoder().encode(TEST_SECRET));
  await assert.rejects(() => verifySessionToken(expired, TEST_SECRET));
});

test("cookies carry hardening flags and parse back", () => {
  const cookie = sessionCookie("tok123");
  assert.match(cookie, /^session=tok123;/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Path=\//);
  assert.match(cookie, /Max-Age=604800/);

  assert.match(clearSessionCookie(), /Max-Age=0/);
  assert.match(clearSessionCookie(), /Expires=Thu, 01 Jan 1970/);

  const request = new Request("http://localhost/", {
    headers: { Cookie: "theme=dark; session=abc%3D; other=1" },
  });
  assert.equal(getSessionToken(request), "abc=");
  assert.equal(getSessionToken(new Request("http://localhost/")), null);
});

test("valid login returns 200 user (no hash) + hardened session cookie", async () => {
  const db = fakeDb(makeUser());
  const response = await login(VALID_LOGIN, db);

  assert.equal(response.status, 200);
  const text = await response.text();
  assert.equal(text.includes("password_hash"), false);
  assert.equal(text.includes(VALID_PASSWORD), false);
  const body = JSON.parse(text) as { user: Record<string, unknown> };
  assert.equal(body.user.id, 7);
  assert.equal(body.user.role, "player");

  const setCookie = response.headers.get("set-cookie") ?? "";
  assert.match(setCookie, /^session=/);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /Secure/);
  assert.match(setCookie, /SameSite=Lax/);

  const token = setCookie.split(";")[0].slice("session=".length);
  assert.deepEqual(await verifySessionToken(token, TEST_SECRET), {
    id: 7,
    role: "player",
  });

  assert.equal(db.calls.length, 1);
  assert.deepEqual(db.calls[0].params, ["202600000099"]);
});

test("wrong password, unknown user, and banned user all return the same generic 401", async () => {
  const wrongPassword = await login(
    { ...VALID_LOGIN, password: "wrong-password-1" },
    fakeDb(makeUser()),
  );
  const wrongText = await wrongPassword.text();

  const unknownUser = await login(VALID_LOGIN, fakeDb(null));
  const bannedUser = await login(VALID_LOGIN, fakeDb(makeUser({ status: "banned" })));

  for (const response of [wrongPassword, unknownUser, bannedUser]) {
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("set-cookie"), null);
  }
  assert.equal(await unknownUser.text(), wrongText);
  assert.equal(await bannedUser.text(), wrongText);
});

test("missing/short JWT_SECRET fails closed with 500 before any DB work", async () => {
  for (const env of [{ JWT_SECRET: undefined }, { JWT_SECRET: "short" }]) {
    const db = fakeDb(makeUser());
    const response = await login(VALID_LOGIN, db, env);
    assert.equal(response.status, 500);
    assert.equal(response.headers.get("set-cookie"), null);
    assert.equal(db.calls.length, 0);
  }
});

test("malformed logins return 400 and never touch the DB", async () => {
  const db = fakeDb(makeUser());
  assert.equal((await login({ ...VALID_LOGIN, student_id: "123" }, db)).status, 400);
  assert.equal((await login({ ...VALID_LOGIN, role: "supervisor" }, db)).status, 400);
  assert.equal((await login("{not json", db)).status, 400);
  assert.equal(db.calls.length, 0);
});

test("logout clears the cookie", async () => {
  const handler = logoutPost as unknown as Handler;
  const response = await handler({ request: new Request("http://localhost/api/auth/logout", { method: "POST" }) });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  const setCookie = response.headers.get("set-cookie") ?? "";
  assert.match(setCookie, /^session=;/);
  assert.match(setCookie, /Max-Age=0/);
  assert.match(setCookie, /HttpOnly/);
});
