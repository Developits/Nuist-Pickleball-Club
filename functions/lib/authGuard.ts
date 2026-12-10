import {
  getSessionToken,
  requireJwtSecret,
  verifySessionToken,
} from "./session.ts";

export interface AuthGuardEnv {
  DB: D1Database;
  JWT_SECRET?: string;
}

/** User as read fresh from the DB on every request — never the token claims. */
export interface AuthenticatedUser {
  id: number;
  student_id: string;
  name: string;
  gender: string;
  role: string;
  status: string;
}

export type GuardResult =
  | { ok: true; user: AuthenticatedUser }
  | { ok: false; response: Response };

function errorResponse(status: number, error: string, message: string): GuardResult {
  return {
    ok: false,
    response: Response.json(
      { error, message },
      { status, headers: { "Cache-Control": "no-store" } },
    ),
  };
}

function unauthorized(): GuardResult {
  return errorResponse(401, "unauthorized", "Authentication required.");
}

async function loadAuthenticatedUser(
  request: Request,
  env: AuthGuardEnv,
): Promise<GuardResult> {
  const token = getSessionToken(request);
  if (!token) {
    return unauthorized();
  }

  let secret: string;
  try {
    secret = requireJwtSecret(env);
  } catch {
    console.error("jwt_secret_invalid");
    return errorResponse(
      500,
      "internal_error",
      "Authentication is unavailable. Please try again later.",
    );
  }

  let claims: { id: number; role: string };
  try {
    claims = await verifySessionToken(token, secret);
  } catch {
    return unauthorized();
  }

  let user: AuthenticatedUser | null;
  try {
    // Role/status are always re-read from the DB (AGENT.md §4): the role
    // claim inside the token is a snapshot and is never trusted here, so
    // promotions, bans, and deletions take effect on the very next request.
    user = await env.DB.prepare(
      "SELECT id, student_id, name, gender, role, status FROM users WHERE id = ?",
    )
      .bind(claims.id)
      .first<AuthenticatedUser>();
  } catch {
    console.error("auth_guard_failed");
    return errorResponse(
      500,
      "internal_error",
      "Authentication failed. Please try again.",
    );
  }

  if (!user) {
    return unauthorized();
  }
  if (user.status !== "active") {
    return errorResponse(403, "forbidden", "Account is not active.");
  }
  return { ok: true, user };
}

export function requireAuthenticatedUser(
  request: Request,
  env: AuthGuardEnv,
): Promise<GuardResult> {
  return loadAuthenticatedUser(request, env);
}

export async function requireSupervisor(
  request: Request,
  env: AuthGuardEnv,
): Promise<GuardResult> {
  const result = await loadAuthenticatedUser(request, env);
  if (!result.ok) {
    return result;
  }
  if (result.user.role !== "supervisor") {
    return errorResponse(403, "forbidden", "Supervisor access required.");
  }
  return result;
}
