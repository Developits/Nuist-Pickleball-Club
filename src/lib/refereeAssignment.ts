/**
 * System referee assignment (ARCHITECTURE.md §4.3): one roster referee per
 * fixture, balanced load, excluding referees who are playing in — or
 * already refereeing — any overlapping fixture. Deterministic: fixtures in
 * chronological order, ties by fewest assignments then roster order.
 * Caller-supplied existing assignments are preserved (and counted).
 */
export interface AssignableFixture {
  id: number;
  estimatedStartMs: number;
  endMs: number;
  court?: number;
  participantUserIds: readonly number[];
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function assignReferees(
  fixtures: readonly AssignableFixture[],
  rosterUserIds: readonly number[],
  existing?: ReadonlyMap<number, number>,
): Map<number, number | null> {
  const roster = [...new Set(rosterUserIds)];
  const counts = new Map<number, number>(roster.map((id) => [id, 0]));
  const assignments = new Map<number, number | null>();
  const assignedIntervals: {
    refereeId: number;
    startMs: number;
    endMs: number;
  }[] = [];

  const ordered = [...fixtures].sort(
    (a, b) =>
      a.estimatedStartMs - b.estimatedStartMs ||
      (a.court ?? 0) - (b.court ?? 0) ||
      a.id - b.id,
  );

  for (const fixture of ordered) {
    const kept = existing?.get(fixture.id);
    if (kept !== undefined) {
      assignments.set(fixture.id, kept);
      counts.set(kept, (counts.get(kept) ?? 0) + 1);
      assignedIntervals.push({
        refereeId: kept,
        startMs: fixture.estimatedStartMs,
        endMs: fixture.endMs,
      });
      continue;
    }

    const participants = new Set(fixture.participantUserIds);
    let best: number | null = null;
    let bestCount = Number.POSITIVE_INFINITY;
    for (const refereeId of roster) {
      if (participants.has(refereeId)) continue;

      // Playing in any overlapping fixture?
      const playingOverlap = fixtures.some(
        (other) =>
          other.id !== fixture.id &&
          overlaps(
            fixture.estimatedStartMs,
            fixture.endMs,
            other.estimatedStartMs,
            other.endMs,
          ) &&
          other.participantUserIds.includes(refereeId),
      );
      if (playingOverlap) continue;

      // Already refereeing an overlapping fixture?
      const refereeingOverlap = assignedIntervals.some(
        (a) =>
          a.refereeId === refereeId &&
          overlaps(fixture.estimatedStartMs, fixture.endMs, a.startMs, a.endMs),
      );
      if (refereeingOverlap) continue;

      const count = counts.get(refereeId) ?? 0;
      if (count < bestCount) {
        best = refereeId;
        bestCount = count;
      }
    }

    assignments.set(fixture.id, best);
    if (best !== null) {
      counts.set(best, (counts.get(best) ?? 0) + 1);
      assignedIntervals.push({
        refereeId: best,
        startMs: fixture.estimatedStartMs,
        endMs: fixture.endMs,
      });
    }
  }

  return assignments;
}
