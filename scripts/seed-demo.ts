/**
 * Classroom demonstration seed (Group 14 course release).
 *
 * Creates SYNTHETIC local accounts only — run against local D1:
 *   npm run build && npm run db:migrate:local
 *   node scripts/seed-demo.ts            (local, default)
 *   node scripts/seed-demo.ts --remote   (only on a throwaway database)
 *
 * Demo supervisor: 202600000001 / DemoSuper2026!
 * Demo players:    202600000101-108 / DemoPlayer2026!
 * Idempotent: existing student_ids, season label and ratings are kept.
 */
import bcrypt from "bcryptjs";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { seasonPeriodForInstant } from "../src/lib/season.ts";

const execFileAsync = promisify(execFile);
const DATABASE_NAME = "nuist-pickleball-club";

export const DEMO_PLAYERS = [
  { studentId: "202600000101", name: "Alex Morgan", gender: "male" },
  { studentId: "202600000102", name: "Ben Carter", gender: "male" },
  { studentId: "202600000103", name: "Chen Wei", gender: "male" },
  { studentId: "202600000104", name: "David Kim", gender: "male" },
  { studentId: "202600000201", name: "Emma Wilson", gender: "female" },
  { studentId: "202600000202", name: "Fiona Chen", gender: "female" },
  { studentId: "202600000203", name: "Grace Liu", gender: "female" },
  { studentId: "202600000204", name: "Hana Sato", gender: "female" },
] as const;

export const DEMO_SUPERVISOR = {
  studentId: "202600000001",
  name: "Demo Supervisor",
  gender: "female",
} as const;

export const DEMO_PASSWORD_SUPERVISOR = "DemoSuper2026!";
export const DEMO_PASSWORD_PLAYER = "DemoPlayer2026!";

function sqlString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

export async function buildDemoSeedSql(now = new Date()): Promise<string> {
  const season = seasonPeriodForInstant(now);
  const supervisorHash = await bcrypt.hash(DEMO_PASSWORD_SUPERVISOR, 10);
  const playerHash = await bcrypt.hash(DEMO_PASSWORD_PLAYER, 10);
  const nowIso = now.toISOString();

  const lines: string[] = [
    "-- GENERATED demo seed. Synthetic accounts for local classroom use only.",
    `INSERT OR IGNORE INTO seasons (label, starts_on, ends_on, is_current) VALUES (${sqlString(season.label)}, ${sqlString(season.startsOn)}, ${sqlString(season.endsOn)}, 1);`,
    `INSERT OR IGNORE INTO users (student_id, name, gender, password_hash, role, status) VALUES (${sqlString(DEMO_SUPERVISOR.studentId)}, ${sqlString(DEMO_SUPERVISOR.name)}, ${sqlString(DEMO_SUPERVISOR.gender)}, ${sqlString(supervisorHash)}, 'supervisor', 'active');`,
  ];

  for (const player of DEMO_PLAYERS) {
    lines.push(
      `INSERT OR IGNORE INTO users (student_id, name, gender, password_hash, role, status) VALUES (${sqlString(player.studentId)}, ${sqlString(player.name)}, ${sqlString(player.gender)}, ${sqlString(playerHash)}, 'player', 'active');`,
    );
  }

  // Baseline ratings so the leaderboard is populated immediately.
  const ratings: Array<[string, string, number, number, number]> = [
    [DEMO_PLAYERS[0].studentId, "mens_singles", 1620, 12, 9],
    [DEMO_PLAYERS[1].studentId, "mens_singles", 1555, 10, 6],
    [DEMO_PLAYERS[2].studentId, "mens_singles", 1510, 8, 5],
    [DEMO_PLAYERS[4].studentId, "womens_singles", 1580, 11, 8],
    [DEMO_PLAYERS[5].studentId, "womens_singles", 1525, 9, 5],
    [DEMO_PLAYERS[6].studentId, "womens_singles", 1490, 7, 4],
  ];
  for (const [studentId, category, rating, matches, wins] of ratings) {
    lines.push(
      `INSERT OR IGNORE INTO ratings (user_id, season_id, category, rating, matches, wins, losses) SELECT u.id, s.id, ${sqlString(category)}, ${rating}, ${matches}, ${wins}, ${matches - wins} FROM users u, seasons s WHERE u.student_id = ${sqlString(studentId)} AND s.label = ${sqlString(season.label)};`,
    );
  }

  lines.push(
    `INSERT OR IGNORE INTO notices (title, body, pinned, created_by, created_at, updated_at) SELECT 'Welcome to the demo club night', 'Courts 1-3 are open for demonstration matches. Sign in with a demo account and create a challenge.', 1, u.id, ${sqlString(nowIso)}, ${sqlString(nowIso)} FROM users u WHERE u.student_id = ${sqlString(DEMO_SUPERVISOR.studentId)} AND NOT EXISTS (SELECT 1 FROM notices WHERE title = 'Welcome to the demo club night');`,
  );

  return lines.join("\n") + "\n";
}

async function main(): Promise<void> {
  const remote = process.argv.includes("--remote");
  const sql = await buildDemoSeedSql();
  const dir = mkdtempSync(join(tmpdir(), "npc-demo-seed-"));
  const file = join(dir, "seed-demo.sql");
  try {
    writeFileSync(file, sql, { mode: 0o600 });
    const args = [
      "d1",
      "execute",
      DATABASE_NAME,
      `--${remote ? "remote" : "local"}`,
      `--file=${file}`,
    ];
    await execFileAsync("npx", ["wrangler", ...args], { maxBuffer: 10 * 1024 * 1024 });
    console.log(
      `Demo seed applied (${remote ? "remote" : "local"}). Supervisor ${DEMO_SUPERVISOR.studentId} / ${DEMO_PASSWORD_SUPERVISOR}; players 202600000101-104, 202600000201-204 / ${DEMO_PASSWORD_PLAYER}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Demo seed failed.");
    process.exit(1);
  });
}
