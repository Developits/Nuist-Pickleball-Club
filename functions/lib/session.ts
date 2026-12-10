import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE_NAME = "session";
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60; // 7 days
export const MIN_JWT_SECRET_LENGTH = 32;

export interface SessionUser {
  id: number;
  role: string;
}

/**
 * Fail-closed secret handling (AGENT.md §4): there is NO fallback secret.
 * Callers must invoke this before signing/verifying and refuse to operate
 * when it throws.
 */
export function requireJwtSecret(env: { JWT_SECRET?: string }): string {
  const secret = env.JWT_SECRET;
  if (!secret || secret.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET must be set to at least ${MIN_JWT_SECRET_LENGTH} characters.`,
    );
  }
  return secret;
}

function secretKey(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(
  user: SessionUser,
  secret: string,
): Promise<string> {
  return new SignJWT({ role: user.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(user.id))
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(secretKey(secret));
}

export async function verifySessionToken(
  token: string,
  secret: string,
): Promise<SessionUser> {
  let payload: Record<string, unknown>;
  try {
    const verified = await jwtVerify(token, secretKey(secret), {
      algorithms: ["HS256"],
    });
    payload = verified.payload;
  } catch {
    throw new Error("Invalid session token.");
  }

  const userId = Number(payload.sub);
  const role = payload.role;
  if (
    !Number.isInteger(userId) ||
    (role !== "player" && role !== "supervisor")
  ) {
    throw new Error("Invalid session token.");
  }
  return { id: userId, role };
}

export function sessionCookie(token: string): string {
  return (
    `${SESSION_COOKIE_NAME}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; ` +
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`
  );
}

export function clearSessionCookie(): string {
  return (
    `${SESSION_COOKIE_NAME}=; HttpOnly; Secure; SameSite=Lax; Path=/; ` +
    `Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`
  );
}

export function getSessionToken(request: Request): string | null {
  const header = request.headers.get("cookie");
  if (!header) {
    return null;
  }
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${SESSION_COOKIE_NAME}=`)) {
      const value = trimmed.slice(SESSION_COOKIE_NAME.length + 1);
      if (!value) {
        return null;
      }
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return null;
}
