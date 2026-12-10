/**
 * Test double for the D1 binding backed by a real in-memory SQLite
 * database (Node built-in sqlite) with every migration applied in order.
 * Handler tests therefore exercise the actual SQL and constraints.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

interface RunResult {
  success: boolean;
  meta: { changes: number; last_row_id: number };
}

class FakeStatement {
  params: unknown[] = [];
  readonly sql: string;
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync, sql: string) {
    this.db = db;
    this.sql = sql;
  }

  bind(...params: unknown[]): FakeStatement {
    this.params = params;
    return this;
  }

  first(): unknown {
    const row = this.db.prepare(this.sql).get(...this.params);
    return row ?? null;
  }

  all(): { results: unknown[] } {
    return { results: this.db.prepare(this.sql).all(...this.params) };
  }

  runSync(): RunResult {
    const result = this.db.prepare(this.sql).run(...this.params);
    return {
      success: true,
      meta: { changes: Number(result.changes), last_row_id: Number(result.lastRowid) },
    };
  }

  async run(): Promise<RunResult> {
    return this.runSync();
  }
}

class FakeD1 {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  prepare(sql: string): FakeStatement {
    return new FakeStatement(this.db, sql);
  }

  async batch(statements: FakeStatement[]): Promise<RunResult[]> {
    this.db.exec("BEGIN");
    try {
      const results = statements.map((s) => s.runSync());
      this.db.exec("COMMIT");
      return results;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
}

export interface SeedUserInput {
  studentId: string;
  name: string;
  gender: "male" | "female";
  role?: "player" | "supervisor";
  status?: "active" | "banned";
  passwordHash?: string;
}

export interface SeededUser {
  id: number;
  student_id: string;
  name: string;
  gender: string;
  role: string;
  status: string;
}

export function createTestDb() {
  const db = new DatabaseSync(":memory:");
  const migrationsDir = new URL("../migrations", import.meta.url).pathname;
  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    db.exec(readFileSync(join(migrationsDir, file), "utf8"));
  }

  const facade = new FakeD1(db);

  function seedUser(input: SeedUserInput): SeededUser {
    db.prepare(
      "INSERT INTO users (student_id, name, gender, password_hash, role, status) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(
      input.studentId,
      input.name,
      input.gender,
      input.passwordHash ?? "x",
      input.role ?? "player",
      input.status ?? "active",
    );
    return db
      .prepare(
        "SELECT id, student_id, name, gender, role, status FROM users WHERE student_id = ?",
      )
      .get(input.studentId) as unknown as SeededUser;
  }

  return {
    DB: facade as unknown as D1Database,
    db,
    seedUser,
  };
}

export const TEST_SECRET = "test-secret-for-unit-tests-only-0123456789";
