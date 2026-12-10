/**
 * Single-elimination bracket generation (PRD §6.3/§6.4, ARCHITECTURE §4.4).
 * Pure: seeded shuffle in, fixture descriptors out. Byes fall out of the
 * bracket tree naturally — a subtree with exactly one real entry advances
 * that entry without a played fixture.
 */
export type BracketFormat = "one_game" | "best_of_3";

export interface BracketEntryInput {
  entryId: number;
  userIds: number[];
}

export type BracketSlot =
  | { kind: "players"; userIds: number[] }
  | { kind: "winnerOf"; fixtureKey: string }
  | { kind: "loserOf"; fixtureKey: string };

export interface BracketFixtureDescriptor {
  key: string;
  roundNo: number;
  roundLabel: string;
  position: number;
  isThirdPlace: boolean;
  format: BracketFormat;
  team1: BracketSlot;
  team2: BracketSlot;
}

/** mulberry32 PRNG — deterministic for a given seed (draw auditability). */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffleWithRng<T>(items: readonly T[], rng: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function shuffleWithSeed<T>(items: readonly T[], seed: number): T[] {
  return shuffleWithRng(items, mulberry32(seed));
}

export function bracketSizeFor(entryCount: number): number {
  if (entryCount < 2) return entryCount;
  let size = 1;
  while (size < entryCount) size *= 2;
  return size;
}

/** Standard seeding layout: positions for seeds 1..size in bracket order. */
export function standardSeedOrder(size: number): number[] {
  if (size === 1) return [1];
  const prev = standardSeedOrder(size / 2);
  const order: number[] = [];
  for (const seed of prev) {
    order.push(seed, size + 1 - seed);
  }
  return order;
}

function roundLabel(roundNo: number, totalRounds: number, size: number): string {
  const remaining = size >> (roundNo - 1);
  void totalRounds;
  if (remaining === 2) return "Final";
  if (remaining === 4) return "Semifinal";
  if (remaining === 8) return "Quarterfinal";
  return `Round of ${remaining}`;
}

interface BracketNode {
  playerCount: number;
  soleEntry: BracketEntryInput | null;
  fixtureKey: string | null;
}

export function generateBracketFixtures(
  seededEntries: readonly BracketEntryInput[],
): BracketFixtureDescriptor[] {
  const entryCount = seededEntries.length;
  if (entryCount < 2) {
    return [];
  }

  const seenUsers = new Set<number>();
  for (const entry of seededEntries) {
    if (!Number.isInteger(entry.entryId) || entry.entryId <= 0) {
      throw new Error("Bracket entries must have positive entry ids.");
    }
    if (entry.userIds.length === 0) {
      throw new Error("Bracket entries must have at least one player.");
    }
    for (const userId of entry.userIds) {
      if (!Number.isInteger(userId) || userId <= 0) {
        throw new Error("Bracket player user ids must be positive integers.");
      }
      if (seenUsers.has(userId)) {
        throw new Error("A player cannot appear twice in one bracket.");
      }
      seenUsers.add(userId);
    }
  }

  const size = bracketSizeFor(entryCount);
  const totalRounds = Math.log2(size);
  const seedOrder = standardSeedOrder(size);

  let nodes: BracketNode[] = seedOrder.map((seed) => {
    const entry = seededEntries[seed - 1] ?? null;
    return {
      playerCount: entry ? 1 : 0,
      soleEntry: entry,
      fixtureKey: null,
    };
  });

  const fixtures: BracketFixtureDescriptor[] = [];

  const slotFor = (node: BracketNode): BracketSlot => {
    if (node.fixtureKey !== null) {
      return { kind: "winnerOf", fixtureKey: node.fixtureKey };
    }
    if (!node.soleEntry) {
      throw new Error("Bracket subtree has no entry to advance.");
    }
    return { kind: "players", userIds: [...node.soleEntry.userIds] };
  };

  let roundNo = 1;
  while (nodes.length > 1) {
    const nextLevel: BracketNode[] = [];
    for (let i = 0; i < nodes.length; i += 2) {
      const left = nodes[i];
      const right = nodes[i + 1];
      const playerCount = left.playerCount + right.playerCount;
      const soleEntry =
        playerCount === 1 ? (left.soleEntry ?? right.soleEntry) : null;

      if (playerCount < 2) {
        nextLevel.push({ playerCount, soleEntry, fixtureKey: null });
        continue;
      }

      const key = `r${roundNo}p${i / 2 + 1}`;
      fixtures.push({
        key,
        roundNo,
        roundLabel: roundLabel(roundNo, totalRounds, size),
        position: i / 2 + 1,
        isThirdPlace: false,
        format: roundNo === totalRounds ? "best_of_3" : "one_game",
        team1: slotFor(left),
        team2: slotFor(right),
      });
      nextLevel.push({ playerCount, soleEntry: null, fixtureKey: key });
    }
    nodes = nextLevel;
    roundNo += 1;
  }

  // 3rd-place match between the two semifinal losers (best-of-3, PRD §6.4).
  const semifinals = fixtures.filter((f) => f.roundNo === totalRounds - 1);
  if (totalRounds >= 2 && semifinals.length === 2) {
    fixtures.push({
      key: "third-place",
      roundNo: totalRounds,
      roundLabel: "3rd-place match",
      position: 1,
      isThirdPlace: true,
      format: "best_of_3",
      team1: { kind: "loserOf", fixtureKey: semifinals[0].key },
      team2: { kind: "loserOf", fixtureKey: semifinals[1].key },
    });
  }

  return fixtures;
}
