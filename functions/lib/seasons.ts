import {
  seasonPeriodForInstant,
  type SeasonPeriod,
} from "../../src/lib/season.ts";

export interface SeasonRow {
  id: number;
  label: string;
  starts_on: string;
  ends_on: string;
  is_current: number;
  created_at: string;
}

export interface ResolveCurrentSeasonResult {
  season: SeasonRow;
  /** The season that was current before rollover, or null if none. */
  archivedSeason: SeasonRow | null;
  /** Rating rows copied into season_archive by this call (0 if no rollover). */
  archivedRatings: number;
}

const SEASON_COLUMNS = "id, label, starts_on, ends_on, is_current, created_at";

async function selectCurrentSeason(
  env: { DB: D1Database },
): Promise<SeasonRow | null> {
  return env.DB.prepare(
    `SELECT ${SEASON_COLUMNS} FROM seasons WHERE is_current = 1`,
  ).first<SeasonRow>();
}

/** Read-only current-row lookup (no lazy-init write; for public reads). */
export async function getCurrentSeasonRow(
  env: { DB: D1Database },
): Promise<SeasonRow | null> {
  return selectCurrentSeason(env);
}

export async function getSeasonById(
  env: { DB: D1Database },
  id: number,
): Promise<SeasonRow | null> {
  return env.DB.prepare(
    `SELECT ${SEASON_COLUMNS} FROM seasons WHERE id = ?`,
  )
    .bind(id)
    .first<SeasonRow>();
}

export async function getSeasonByStart(
  env: { DB: D1Database },
  startsOn: string,
): Promise<SeasonRow | null> {
  return selectSeasonByStart(env, startsOn);
}

async function selectSeasonByStart(
  env: { DB: D1Database },
  startsOn: string,
): Promise<SeasonRow | null> {
  return env.DB.prepare(
    `SELECT ${SEASON_COLUMNS} FROM seasons WHERE starts_on = ?`,
  )
    .bind(startsOn)
    .first<SeasonRow>();
}

function insertSeasonStatement(env: { DB: D1Database }, period: SeasonPeriod) {
  return env.DB.prepare(
    "INSERT INTO seasons (label, starts_on, ends_on, is_current) VALUES (?, ?, ?, 1)",
  ).bind(period.label, period.startsOn, period.endsOn);
}

/**
 * Resolve the season current at `now` (Asia/Shanghai calendar):
 * - already current → returned as-is, no writes
 * - first ever use → the period row is created and marked current
 * - stale current (rollover date passed) → in ONE D1 batch: clear the old
 *   current flag, snapshot its ratings into season_archive (idempotent via
 *   the archive UNIQUE key), and activate the new period's row
 *
 * Called lazily by future write paths (T-203 result application) so the
 * rollover happens exactly once, on the first write of the new season.
 */
export async function resolveCurrentSeason(
  env: { DB: D1Database },
  now: Date = new Date(),
): Promise<ResolveCurrentSeasonResult> {
  const period = seasonPeriodForInstant(now);
  const current = await selectCurrentSeason(env);

  if (current && current.starts_on === period.startsOn) {
    return { season: current, archivedSeason: null, archivedRatings: 0 };
  }

  const existingTarget = await selectSeasonByStart(env, period.startsOn);

  if (!current) {
    if (existingTarget) {
      await env.DB.batch([
        env.DB.prepare("UPDATE seasons SET is_current = 1 WHERE id = ?").bind(
          existingTarget.id,
        ),
      ]);
      return {
        season: { ...existingTarget, is_current: 1 },
        archivedSeason: null,
        archivedRatings: 0,
      };
    }
    await env.DB.batch([insertSeasonStatement(env, period)]);
    const season = await selectSeasonByStart(env, period.startsOn);
    if (!season) {
      throw new Error("Failed to initialize the current season.");
    }
    return { season, archivedSeason: null, archivedRatings: 0 };
  }

  // Rollover: archive the stale current season, then activate the new one.
  const activate = existingTarget
    ? env.DB.prepare("UPDATE seasons SET is_current = 1 WHERE id = ?").bind(
        existingTarget.id,
      )
    : insertSeasonStatement(env, period);

  const results = await env.DB.batch([
    env.DB.prepare("UPDATE seasons SET is_current = 0 WHERE id = ?").bind(
      current.id,
    ),
    env.DB.prepare(
      "INSERT INTO season_archive (user_id, season_id, category, rating, matches, wins, losses) " +
        "SELECT user_id, season_id, category, rating, matches, wins, losses FROM ratings WHERE season_id = ? " +
        "ON CONFLICT(user_id, season_id, category) DO NOTHING",
    ).bind(current.id),
    activate,
  ]);

  const season = await selectSeasonByStart(env, period.startsOn);
  if (!season) {
    throw new Error("Failed to activate the new season.");
  }
  return {
    season,
    archivedSeason: current,
    archivedRatings: results[1]?.meta.changes ?? 0,
  };
}
