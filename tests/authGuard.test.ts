import assert from "node:assert/strict";
import test from "node:test";
import { SignJWT } from "jose";
import { onRequestGet as meHandler } from "../functions/api/me.ts";
import {
  requireAuthenticatedUser,
  requireSupervisor,
  type AuthenticatedUser,
} from "../functions/lib/authGuard.ts";
import { signSessionToken } from "../functions/lib/session.ts";

// Clearly-fake unit-test secret (not a real credential).
const TEST_SECRET = "test-secret-for-unit-tests-only-0123456789";

function makeDbUser(overrides: Partial<AuthenticatedUser> = {}): AuthenticatedUser {
  return {
    id: 7,
    student_id: "202600000099",
    name: "Local Player",
    gender: "female",
    role: "player",
    status: "active",
    ...overrides,
  };
}

function fakeDb(user: AuthenticatedUser | null) {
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
          };
        },
      };
    },
  };
  return { DB, calls };
}

async function requestWithClaims(
  claim: { id: number; role: string },
  secret: string = TEST_SECRET,
): Promise<Request> {
  const token = await signSessionToken(claim, secret);
  return new Request("http://localhost/api/me", {
    headers: { Cookie: `session=${token}` },
  });
}

function envFor(db: ReturnType<typeof fakeDb>, secret?: string) {
  return { DB: db.DB, JWT_SECRET: secret };
}

test("missing or invalid token is 401 before any DB work", async () => {
  const db = fakeDb(makeDbUser());

  const noCookie = await requireAuthenticatedUser(
    new Request("http://localhost/api/me"),
    envFor(db, TEST_SECRET),
  );
  assert.equal(noCookie.ok, false);
  if (!noCookie.ok) assert.equal(noCookie.response.status, 401);

  const garbage = await requireAuthenticatedUser(
    new Request("http://localhost/api/me", {
      headers: { Cookie: "session=not-a-jwt" },
    }),
    envFor(db, TEST_SECRET),
  );
  assert.equal(garbage.ok, false);
  if (!garbage.ok) assert.equal(garbage.response.status, 401);

  assert.equal(db.calls.length, 0);
});

test("expired token is 401", async () => {
  const expired = await new SignJWT({ role: "player" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("7")
    .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
    .setExpirationTime(Math.floor(Date.now() / 1000) - 3600)
    .sign(new TextEncoder().encode(TEST_SECRET));

  const result = await requireAuthenticatedUser(
    new Request("http://localhost/api/me", {
      headers: { Cookie: `session=${expired}` },
    }),
    envFor(fakeDb(makeDbUser()), TEST_SECRET),
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.response.status, 401);
});

test("valid token but deleted user is 401 (DB is re-read every request)", async () => {
  const db = fakeDb(null);
  const result = await requireAuthenticatedUser(
    await requestWithClaims({ id: 7, role: "player" }),
    envFor(db, TEST_SECRET),
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.response.status, 401);
  assert.deepEqual(db.calls[0].params, [7]);
});

test("banned active-token user is 403", async () => {
  const result = await requireAuthenticatedUser(
    await requestWithClaims({ id: 7, role: "player" }),
    envFor(fakeDb(makeDbUser({ status: "banned" })), TEST_SECRET),
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.response.status, 403);
});

test("missing JWT secret fails closed with 500 before DB work", async () => {
  const db = fakeDb(makeDbUser());
  const result = await requireAuthenticatedUser(
    await requestWithClaims({ id: 7, role: "player" }),
    envFor(db, undefined),
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.response.status, 500);
  assert.equal(db.calls.length, 0);
});

test("token role claim is ignored: stale supervisor claim does not grant access", async () => {
  // Token says supervisor, DB says player -> supervisor guard must deny.
  const result = await requireSupervisor(
    await requestWithClaims({ id: 7, role: "supervisor" }),
    envFor(fakeDb(makeDbUser({ role: "player" })), TEST_SECRET),
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.response.status, 403);
});

test("fresh DB promotion grants supervisor access even with a player claim", async () => {
  // Token issued as player, DB has since promoted the user -> allow.
  const result = await requireSupervisor(
    await requestWithClaims({ id: 7, role: "player" }),
    envFor(fakeDb(makeDbUser({ role: "supervisor" })), TEST_SECRET),
  );
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.user.role, "supervisor");
});

test("banned supervisor is denied by requireSupervisor", async () => {
  const result = await requireSupervisor(
    await requestWithClaims({ id: 7, role: "supervisor" }),
    envFor(
      fakeDb(makeDbUser({ role: "supervisor", status: "banned" })),
      TEST_SECRET,
    ),
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.response.status, 403);
});

test("GET /api/me returns the DB user, 401/403 via the guard", async () => {
  const handler = meHandler as unknown as (ctx: unknown) => Promise<Response>;

  const anonymous = await handler({
    request: new Request("http://localhost/api/me"),
    env: { DB: fakeDb(makeDbUser()).DB, JWT_SECRET: TEST_SECRET },
  });
  assert.equal(anonymous.status, 401);

  const authed = await handler({
    request: await requestWithClaims({ id: 7, role: "player" }),
    env: {
      DB: fakeDb(makeDbUser({ name: "Fresh DB Name" })).DB,
      JWT_SECRET: TEST_SECRET,
    },
  });
  assert.equal(authed.status, 200);
  const body = (await authed.json()) as { user: Record<string, unknown> };
  assert.equal(body.user.name, "Fresh DB Name");
  assert.equal(body.user.role, "player");
  assert.equal("password_hash" in body.user, false);

  const banned = await handler({
    request: await requestWithClaims({ id: 7, role: "player" }),
    env: {
      DB: fakeDb(makeDbUser({ status: "banned" })).DB,
      JWT_SECRET: TEST_SECRET,
    },
  });
  assert.equal(banned.status, 403);
});
