import { getSessionToken } from "./session.ts";

export interface RateBucketConfig {
  bucket: string;
  limitPerMinute: number;
  keyScope: "ip" | "ip+user";
}

export function rateLimitConfigFor(request: Request): RateBucketConfig {
  const { pathname } = new URL(request.url);
  const method = request.method.toUpperCase();

  if (method === "POST" && pathname === "/api/auth/login") {
    return { bucket: "auth-login", limitPerMinute: 10, keyScope: "ip" };
  }
  if (method === "POST" && pathname === "/api/auth/register") {
    return { bucket: "auth-register", limitPerMinute: 5, keyScope: "ip" };
  }
  if (
    method === "POST" &&
    /^\/api\/fixtures\/\d+\/(rally|undo)$/.test(pathname)
  ) {
    return { bucket: "fixture-actions", limitPerMinute: 600, keyScope: "ip+user" };
  }
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    return { bucket: "mutations", limitPerMinute: 120, keyScope: "ip+user" };
  }
  return { bucket: "reads", limitPerMinute: 600, keyScope: "ip+user" };
}

export function clientIp(request: Request): string {
  return request.headers.get("cf-connecting-ip")?.trim() || "unknown";
}

/**
 * Partition key fragment from the session cookie's UNVERIFIED sub claim.
 * This is only a rate-limit partition (authorization is always verified
 * downstream by the guards); auth buckets ignore it entirely (IP-only).
 */
export function userPartForKey(request: Request): string {
  const token = getSessionToken(request);
  if (!token) return "anon";
  const payloadSegment = token.split(".")[1];
  if (!payloadSegment) return "anon";
  try {
    const base64 = payloadSegment.replaceAll("-", "+").replaceAll("_", "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const payload = JSON.parse(atob(padded)) as { sub?: unknown };
    // JWT sub is a string by spec ("1"), but tolerate numeric claims too.
    const sub =
      typeof payload.sub === "string" && /^\d+$/.test(payload.sub)
        ? Number(payload.sub)
        : Number.isInteger(payload.sub)
          ? (payload.sub as number)
          : null;
    return sub !== null ? `u${sub}` : "anon";
  } catch {
    return "anon";
  }
}

export type RateLimitDecision =
  | { allowed: true }
  | { allowed: false; bucket: string; limitPerMinute: number; retryAfterSeconds: number };

export async function checkRateLimit(
  env: { DB: D1Database },
  request: Request,
): Promise<RateLimitDecision> {
  const config = rateLimitConfigFor(request);
  const key =
    config.keyScope === "ip"
      ? clientIp(request)
      : `${clientIp(request)}|${userPartForKey(request)}`;
  const nowSeconds = Math.floor(Date.now() / 1000);
  const windowStart = Math.floor(nowSeconds / 60) * 60;

  let count: number;
  try {
    const row = await env.DB.prepare(
      "INSERT INTO rate_limits (bucket, key, window_start, count) VALUES (?, ?, ?, 1) " +
        "ON CONFLICT(bucket, key, window_start) DO UPDATE SET count = rate_limits.count + 1 RETURNING count",
    )
      .bind(config.bucket, key, windowStart)
      .first<{ count: number }>();
    count = row?.count ?? 1;
  } catch {
    // Fail open: the limiter shares the app DB, so a limiter failure
    // coincides with endpoint failures anyway; log and let traffic flow.
    console.error("rate_limit_failed");
    return { allowed: true };
  }

  try {
    await env.DB.prepare(
      "DELETE FROM rate_limits WHERE bucket = ? AND key = ? AND window_start < ?",
    )
      .bind(config.bucket, key, windowStart - 3600)
      .run();
  } catch {
    // Pruning is best-effort.
  }

  if (count <= config.limitPerMinute) {
    return { allowed: true };
  }
  return {
    allowed: false,
    bucket: config.bucket,
    limitPerMinute: config.limitPerMinute,
    retryAfterSeconds: windowStart + 60 - nowSeconds,
  };
}

export function rateLimitedResponse(decision: Exclude<RateLimitDecision, { allowed: true }>): Response {
  return Response.json(
    { error: "rate_limited", message: "Too many requests. Please wait a bit and try again." },
    {
      status: 429,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": String(Math.max(1, decision.retryAfterSeconds)),
      },
    },
  );
}

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

export function applySecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  headers.set(
    "Strict-Transport-Security",
    "max-age=63072000; includeSubDomains",
  );
  headers.set("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
