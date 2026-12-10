/**
 * Auto-scheduler (ARCHITECTURE.md §4.3): assign each fixture to the
 * earliest court slot at/after its dependencies are ready. Later-round
 * estimates recompute from completed source end-times.
 */
export interface ScheduleFixtureInput {
  id: number;
  roundNo: number;
  position: number;
  isThirdPlace: boolean;
  format: "one_game" | "best_of_3";
  sourceFixtureIds: number[];
}

export interface ScheduleOptions {
  courtsCount: number;
  startTimeMs: number;
  oneGameMs: number;
  bestOfThreeMs: number;
  changeoverMs: number;
  /** Actual end times for already-completed source fixtures. */
  completedEndMs?: ReadonlyMap<number, number>;
  /** Per-court next-free times (defaults to tournament start for all). */
  courtAvailableMs?: readonly number[];
}

export interface ScheduledFixture {
  fixtureId: number;
  court: number;
  estimatedStartMs: number;
  endMs: number;
  slotMinutes: number;
}

export function computeSchedule(
  fixtures: readonly ScheduleFixtureInput[],
  options: ScheduleOptions,
): ScheduledFixture[] {
  if (!Number.isInteger(options.courtsCount) || options.courtsCount < 1) {
    throw new Error("courtsCount must be a positive integer.");
  }
  for (const [label, value] of [
    ["oneGameMs", options.oneGameMs],
    ["bestOfThreeMs", options.bestOfThreeMs],
  ] as const) {
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error(`${label} must be a positive number.`);
    }
  }
  if (!Number.isFinite(options.changeoverMs) || options.changeoverMs < 0) {
    throw new Error("changeoverMs must be a non-negative number.");
  }
  if (!Number.isFinite(options.startTimeMs)) {
    throw new Error("startTimeMs must be finite.");
  }
  if (
    options.courtAvailableMs !== undefined &&
    options.courtAvailableMs.length !== options.courtsCount
  ) {
    throw new Error("courtAvailableMs must match courtsCount.");
  }

  const courtAvailable = options.courtAvailableMs
    ? [...options.courtAvailableMs]
    : Array.from({ length: options.courtsCount }, () => options.startTimeMs);

  const ends = new Map<number, number>(options.completedEndMs ?? []);
  const ordered = [...fixtures].sort(
    (a, b) =>
      a.roundNo - b.roundNo ||
      Number(a.isThirdPlace) - Number(b.isThirdPlace) ||
      a.position - b.position,
  );

  const result: ScheduledFixture[] = [];
  for (const fixture of ordered) {
    // Already-completed fixtures keep their actual end (pre-seeded above)
    // and do not consume court capacity in this recomputation.
    if (options.completedEndMs?.has(fixture.id)) {
      continue;
    }
    const durationMs =
      (fixture.format === "best_of_3"
        ? options.bestOfThreeMs
        : options.oneGameMs) + options.changeoverMs;

    let readyMs = options.startTimeMs;
    for (const sourceId of fixture.sourceFixtureIds) {
      const sourceEnd = ends.get(sourceId);
      if (sourceEnd === undefined) {
        throw new Error(`Unknown or unscheduled source fixture ${sourceId}.`);
      }
      readyMs = Math.max(readyMs, sourceEnd);
    }

    let bestCourt = 0;
    let bestStart = Number.POSITIVE_INFINITY;
    for (let court = 0; court < courtAvailable.length; court++) {
      const start = Math.max(readyMs, courtAvailable[court]);
      if (start < bestStart) {
        bestStart = start;
        bestCourt = court;
      }
    }

    const endMs = bestStart + durationMs;
    courtAvailable[bestCourt] = endMs;
    ends.set(fixture.id, endMs);
    result.push({
      fixtureId: fixture.id,
      court: bestCourt + 1,
      estimatedStartMs: bestStart,
      endMs,
      slotMinutes: durationMs / 60000,
    });
  }
  return result;
}

/** 09:00 in Asia/Shanghai on a YYYY-MM-DD tournament date, as epoch ms. */
export function tournamentDayStartMs(dateOnly: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOnly);
  if (!match) {
    throw new Error("Tournament start date must be YYYY-MM-DD.");
  }
  // 09:00 CST (UTC+8) == 01:00 UTC.
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 1, 0, 0);
}
