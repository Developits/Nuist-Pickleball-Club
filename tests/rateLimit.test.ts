import assert from "node:assert/strict";
import test from "node:test";
import { onRequest as middleware } from "../functions/_middleware.ts";
import {
  checkRateLimit,
  rateLimitConfigFor,
} from "../functions/lib/rateLimit.ts";
import { signSessionToken } from "../functions/lib/session.ts";
import { createTestDb, TEST_SECRET } from "./fakeD1.ts";

function req(method: string, path: string, headers: Record<string, string> = {}) {
  return new Request(`http://localhost${path}`, { method, headers });
}

test("bucket classification: auth strict, rally generous, mutations, reads", () => {
  assert.deepEqual(
    rateLimitConfigFor(req("POST", "/api/auth/login")),
    { bucket: "auth-login", limitPerMinute: 10, keyScope: "ip" },
  );
  assert.equal(
    rateLimitConfigFor(req("POST", "/api/auth/register")).limitPerMinute,
    5,
  );
  assert.equal(
    rateLimitConfigFor(req("POST", "/api/fixtures/12/rally")).bucket,
    "fixture-actions",
  );
  assert.equal(
    rateLimitConfigFor(req("POST", "/api/challenges")).bucket,
    "mutations",
  );
  assert.equal(rateLimitConfigFor(req("GET", "/api/leaderboard")).bucket, "reads");
});

test("middleware: login bucket limits by IP, other buckets unaffected, headers applied", async () => {
  const db = createTestDb();
  const context = (request: Request) =>
    ({
      request,
      env: { DB: db.DB },
      next: async () =>
        Response.json({ ok: true }, { headers: { "Content-Type": "application/json" } }),
    }) as never;

  let lastStatus = 0;
  let lastHeaders: Headers | null = null;
  for (let i = 0; i < 11; i++) {
    const response = (await middleware(
      context(
        req("POST", "/api/auth/login", { "cf-connecting-ip": "203.0.113.9" }),
      ),
    )) as Response;
    lastStatus = response.status;
    lastHeaders = response.headers;
    if (i === 0) {
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("x-content-type-options"), "nosniff");
      assert.equal(response.headers.get("x-frame-options"), "DENY");
      assert.match(response.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
    }
  }
  assert.equal(lastStatus, 429);
  assert.ok(Number(lastHeaders?.get("retry-after") ?? 0) >= 1);

  // A different IP has its own bucket.
  const otherIp = (await middleware(
    context(req("POST", "/api/auth/login", { "cf-connecting-ip": "203.0.113.10" })),
  )) as Response;
  assert.equal(otherIp.status, 200);

  // Reads are a separate bucket from the exhausted login bucket.
  const read = (await middleware(
    context(req("GET", "/api/leaderboard", { "cf-connecting-ip": "203.0.113.9" })),
  )) as Response;
  assert.equal(read.status, 200);
});

test("checkRateLimit: mutation limit partitions by user id claim", async () => {
  const db = createTestDb();
  const user = db.seedUser({ studentId: "202600000101", name: "P", gender: "male" });
  const token = await signSessionToken({ id: user.id, role: user.role }, TEST_SECRET);
  const mkReq = () =>
    req("POST", "/api/challenges", {
      "cf-connecting-ip": "198.51.100.7",
      Cookie: `session=${token}`,
    });

  let allowed = 0;
  let denied = false;
  for (let i = 0; i < 121; i++) {
    const decision = await checkRateLimit({ DB: db.DB }, mkReq());
    if (decision.allowed) allowed++;
    else denied = true;
  }
  assert.equal(allowed, 120);
  assert.equal(denied, true);

  // A different user id (different partition) is unaffected.
  const token2 = await signSessionToken({ id: user.id + 1, role: "player" }, TEST_SECRET);
  const other = await checkRateLimit(
    { DB: db.DB },
    req("POST", "/api/challenges", {
      "cf-connecting-ip": "198.51.100.7",
      Cookie: `session=${token2}`,
    }),
  );
  assert.equal(other.allowed, true);
});

test("limiter fails open when its store errors", async () => {
  const brokenDb = {
    prepare: () => {
      throw new Error("db down");
    },
  };
  const decision = await checkRateLimit(
    { DB: brokenDb as never },
    req("POST", "/api/auth/login", { "cf-connecting-ip": "203.0.113.1" }),
  );
  assert.equal(decision.allowed, true);
});
