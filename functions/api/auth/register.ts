import bcrypt from "bcryptjs";
import { isValidStudentId } from "../../../src/lib/studentId.ts";

export interface RegisterEnv {
  DB: D1Database;
}

// In-Worker hashing cost (ARCHITECTURE.md §6: bcrypt cost >= 10). The
// bootstrap script uses cost 12 under Node; bcrypt verify reads the cost
// from the stored hash, so mixed costs are fine.
const BCRYPT_COST = 10;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 72; // bcrypt input limit — reject, never truncate silently
const MAX_NAME_LENGTH = 100;

const ALLOWED_FIELDS = new Set(["student_id", "name", "gender", "password"]);

export interface RegisterBody {
  student_id: string;
  name: string;
  gender: "male" | "female";
  password: string;
}

export type RegisterValidation =
  | { ok: true; data: RegisterBody }
  | { ok: false; message: string };

export function validateRegisterBody(value: unknown): RegisterValidation {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, message: "Request body must be a JSON object." };
  }

  const fields = value as Record<string, unknown>;
  const unexpected = Object.keys(fields).filter(
    (key) => !ALLOWED_FIELDS.has(key),
  );
  if (unexpected.length > 0) {
    return {
      ok: false,
      message: `Unexpected field(s): ${unexpected.join(", ")}.`,
    };
  }

  const { student_id, name, gender, password } = fields;

  if (typeof student_id !== "string" || !isValidStudentId(student_id)) {
    return {
      ok: false,
      message:
        "student_id must be exactly 12 digits starting with a year 1900-2099.",
    };
  }
  if (typeof name !== "string") {
    return { ok: false, message: "name is required." };
  }
  const trimmedName = name.trim();
  if (trimmedName.length === 0 || trimmedName.length > MAX_NAME_LENGTH) {
    return {
      ok: false,
      message: `name must be 1-${MAX_NAME_LENGTH} characters.`,
    };
  }
  if (gender !== "male" && gender !== "female") {
    return { ok: false, message: "gender must be 'male' or 'female'." };
  }
  if (
    typeof password !== "string" ||
    password.length < MIN_PASSWORD_LENGTH ||
    password.length > MAX_PASSWORD_LENGTH
  ) {
    return {
      ok: false,
      message: `password must be ${MIN_PASSWORD_LENGTH}-${MAX_PASSWORD_LENGTH} characters.`,
    };
  }

  return {
    ok: true,
    data: { student_id, name: trimmedName, gender, password },
  };
}

function jsonError(status: number, error: string, message: string): Response {
  return Response.json(
    { error, message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export const onRequestPost: PagesFunction<RegisterEnv> = async ({
  request,
  env,
}) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "validation_error", "Request body must be valid JSON.");
  }

  const validation = validateRegisterBody(body);
  if (!validation.ok) {
    return jsonError(400, "validation_error", validation.message);
  }
  const { student_id, name, gender, password } = validation.data;

  let lastRowId: number | undefined;
  try {
    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
    const result = await env.DB.prepare(
      "INSERT INTO users (student_id, name, gender, password_hash, role, status) VALUES (?, ?, ?, ?, 'player', 'active')",
    )
      .bind(student_id, name, gender, passwordHash)
      .run();
    lastRowId = result.meta.last_row_id;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("UNIQUE")) {
      return jsonError(409, "conflict", "student_id is already registered.");
    }
    console.error("registration_failed");
    return jsonError(
      500,
      "internal_error",
      "Registration failed. Please try again.",
    );
  }

  return Response.json(
    {
      user: {
        ...(typeof lastRowId === "number" ? { id: lastRowId } : {}),
        student_id,
        name,
        gender,
        role: "player",
        status: "active",
      },
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
};
