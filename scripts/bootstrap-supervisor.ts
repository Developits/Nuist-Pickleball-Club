/**
 * First-supervisor bootstrap (T-004).
 *
 * Creates the first Supervisor account directly in D1 — never via public
 * registration. Inputs come only from environment variables (never argv,
 * so the password stays out of shell history / process listings):
 *
 *   BOOTSTRAP_STUDENT_ID   12 digits, first 4 a year 1900-2099
 *   BOOTSTRAP_NAME         display name
 *   BOOTSTRAP_GENDER       male | female
 *   BOOTSTRAP_PASSWORD     at least 12 characters
 *
 * Run with `--remote` (default `--local`):
 *   node scripts/bootstrap-supervisor.ts [--remote]
 *
 * Refuses to run if any supervisor already exists. The INSERT is written
 * to a short-lived 0600 temp file passing the hash to `wrangler d1
 * execute --file`; the file is deleted afterwards. Nothing secret is
 * ever logged.
 */
import bcrypt from "bcryptjs";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { isValidStudentId } from "../src/lib/studentId.ts";

const execFileAsync = promisify(execFile);

// Keep in sync with `database_name` in wrangler.toml.
const DATABASE_NAME = "nuist-pickleball-club";
const BCRYPT_COST = 12;
const MIN_PASSWORD_LENGTH = 12;

const USAGE = `Usage: node scripts/bootstrap-supervisor.ts [--local|--remote]

Required env: BOOTSTRAP_STUDENT_ID, BOOTSTRAP_NAME, BOOTSTRAP_GENDER (male|female), BOOTSTRAP_PASSWORD (12+ chars)`;

export interface BootstrapConfig {
  studentId: string;
  name: string;
  gender: "male" | "female";
  password: string;
  remote: boolean;
}

export function parseBootstrapConfig(
  env: NodeJS.ProcessEnv,
  args: string[],
): BootstrapConfig {
  let remote = false;
  for (const arg of args) {
    if (arg === "--remote") {
      remote = true;
    } else if (arg === "--local") {
      remote = false;
    } else {
      throw new Error(`Unknown argument: ${arg}\n${USAGE}`);
    }
  }

  const required = [
    "BOOTSTRAP_STUDENT_ID",
    "BOOTSTRAP_NAME",
    "BOOTSTRAP_GENDER",
    "BOOTSTRAP_PASSWORD",
  ] as const;
  const missing = required.filter((key) => !env[key]?.trim());
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(", ")}`,
    );
  }

  const studentId = env.BOOTSTRAP_STUDENT_ID!.trim();
  const name = env.BOOTSTRAP_NAME!.trim();
  const gender = env.BOOTSTRAP_GENDER!.trim().toLowerCase();

  if (!isValidStudentId(studentId)) {
    throw new Error(
      "BOOTSTRAP_STUDENT_ID must be exactly 12 digits starting with a year 1900-2099.",
    );
  }
  if (gender !== "male" && gender !== "female") {
    throw new Error("BOOTSTRAP_GENDER must be 'male' or 'female'.");
  }

  const password = env.BOOTSTRAP_PASSWORD!;
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `BOOTSTRAP_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters.`,
    );
  }

  return { studentId, name, gender, password, remote };
}

export function sqlString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

interface WranglerResult {
  results?: Array<Record<string, unknown>>;
}

/** Extract the count column (`n`) from `wrangler d1 execute --json` output. */
export function parseCountJson(stdout: string): number {
  const start = stdout.search(/[[{]/);
  if (start < 0) {
    throw new Error("Could not parse Wrangler output.");
  }
  const parsed: unknown = JSON.parse(stdout.slice(start));
  const first: WranglerResult | undefined = Array.isArray(parsed)
    ? (parsed[0] as WranglerResult | undefined)
    : (parsed as WranglerResult);
  const row = first?.results?.[0];
  const value = row?.n ?? (row ? Object.values(row)[0] : undefined);
  if (typeof value !== "number") {
    throw new Error("Could not parse Wrangler output.");
  }
  return value;
}

async function wranglerD1(args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("npx", ["wrangler", "d1", "execute", DATABASE_NAME, ...args], {
    cwd: process.cwd(),
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
  });
  return stdout;
}

async function countWhere(remote: boolean, where: string): Promise<number> {
  const scope = remote ? "--remote" : "--local";
  const stdout = await wranglerD1([
    scope,
    "--json",
    "--command",
    `SELECT COUNT(*) AS n FROM users WHERE ${where}`,
  ]);
  return parseCountJson(stdout);
}

export async function main(
  argv: string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(USAGE);
    return;
  }

  const config = parseBootstrapConfig(env, argv);

  const supervisors = await countWhere(config.remote, `role = 'supervisor'`);
  if (supervisors > 0) {
    throw new Error(
      "A supervisor already exists. Bootstrap refuses to create another; use supervisor promotion (T-104) instead.",
    );
  }

  const duplicates = await countWhere(
    config.remote,
    `student_id = ${sqlString(config.studentId)}`,
  );
  if (duplicates > 0) {
    throw new Error(
      "That student_id already exists. Bootstrap will not overwrite an existing account.",
    );
  }

  const passwordHash = await bcrypt.hash(config.password, BCRYPT_COST);
  const insertSql =
    `INSERT INTO users (student_id, name, gender, password_hash, role, status) VALUES (` +
    `${sqlString(config.studentId)}, ${sqlString(config.name)}, ${sqlString(config.gender)}, ` +
    `${sqlString(passwordHash)}, 'supervisor', 'active');`;

  const dir = mkdtempSync(join(tmpdir(), "npc-bootstrap-"));
  try {
    const file = join(dir, "bootstrap.sql");
    writeFileSync(file, insertSql, { encoding: "utf8", mode: 0o600 });
    await wranglerD1([
      config.remote ? "--remote" : "--local",
      "--file",
      file,
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  console.log(
    `Supervisor bootstrap complete (${config.remote ? "remote" : "local"}). Sign in with the bootstrap student_id.`,
  );
}

const entryPoint = process.argv[1];
if (entryPoint && import.meta.url === pathToFileURL(entryPoint).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Bootstrap failed.");
    process.exit(1);
  });
}
