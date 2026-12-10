import bcrypt from "bcryptjs";
import { isValidStudentId } from "../../../src/lib/studentId.ts";
import {
  requireJwtSecret,
  sessionCookie,
  signSessionToken,
} from "../../lib/session.ts";

export interface LoginEnv {
  DB: D1Database;
  JWT_SECRET?: string;
}

const ALLOWED_FIELDS = new Set(["student_id", "password"]);

// Dummy bcrypt hash compared against when the student_id does not exist,
// so unknown-user and wrong-password responses take a similar path.
// The comparison result is ignored on that path (always 401).
const DUMMY_PASSWORD_HASH =
  "$2b$10$vA0rjSQMoUoos4wFlELT1e7wMG3FWVlIx1JJO74xZuzG5TIrclwKe";

interface UserRow {
  id: number;
  student_id: string;
  name: string;
  gender: string;
  password_hash: string;
  role: string;
  status: string;
}

function jsonError(status: number, error: string, message: string): Response {
  return Response.json(
    { error, message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function invalidCredentials(): Response {
  return jsonError(
    401,
    "invalid_credentials",
    "Invalid student_id or password.",
  );
}

export const onRequestPost: PagesFunction<LoginEnv> = async ({
  request,
  env,
}) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "validation_error", "Request body must be valid JSON.");
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return jsonError(400, "validation_error", "Request body must be a JSON object.");
  }
  const fields = body as Record<string, unknown>;
  const unexpected = Object.keys(fields).filter(
    (key) => !ALLOWED_FIELDS.has(key),
  );
  if (unexpected.length > 0) {
    return jsonError(
      400,
      "validation_error",
      `Unexpected field(s): ${unexpected.join(", ")}.`,
    );
  }

  const { student_id, password } = fields;
  if (typeof student_id !== "string" || !isValidStudentId(student_id)) {
    return jsonError(
      400,
      "validation_error",
      "student_id must be exactly 12 digits starting with a year 1900-2099.",
    );
  }
  if (typeof password !== "string" || password.length === 0 || password.length > 72) {
    return jsonError(400, "validation_error", "password is required.");
  }

  // Fail closed: no token work (and no DB work) without a valid secret.
  let secret: string;
  try {
    secret = requireJwtSecret(env);
  } catch {
    console.error("jwt_secret_invalid");
    return jsonError(
      500,
      "internal_error",
      "Login is unavailable. Please try again later.",
    );
  }

  let user: UserRow | null;
  try {
    user = await env.DB.prepare(
      "SELECT id, student_id, name, gender, password_hash, role, status FROM users WHERE student_id = ?",
    )
      .bind(student_id)
      .first<UserRow>();
  } catch {
    console.error("login_failed");
    return jsonError(
      500,
      "internal_error",
      "Login failed. Please try again.",
    );
  }

  let passwordOk: boolean;
  try {
    passwordOk = await bcrypt.compare(
      password,
      user ? user.password_hash : DUMMY_PASSWORD_HASH,
    );
  } catch {
    passwordOk = false;
  }

  if (!user || !passwordOk || user.status !== "active") {
    return invalidCredentials();
  }

  const token = await signSessionToken(
    { id: user.id, role: user.role },
    secret,
  );

  return Response.json(
    {
      user: {
        id: user.id,
        student_id: user.student_id,
        name: user.name,
        gender: user.gender,
        role: user.role,
        status: user.status,
      },
    },
    {
      headers: {
        "Cache-Control": "no-store",
        "Set-Cookie": sessionCookie(token),
      },
    },
  );
};
