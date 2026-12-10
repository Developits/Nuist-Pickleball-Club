import assert from "node:assert/strict";
import test from "node:test";
import {
  bracketSizeFor,
  generateBracketFixtures,
  shuffleWithSeed,
  standardSeedOrder,
  type BracketEntryInput,
} from "./bracket.ts";
import { assignReferees } from "./refereeAssignment.ts";
import {
  computeSchedule,
  tournamentDayStartMs,
  type ScheduleFixtureInput,
} from "./scheduler.ts";

const entry = (entryId: number, ...userIds: number[]): BracketEntryInput => ({
  entryId,
  userIds,
});

test("bracket sizes and standard seeding order", () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 8, 9].map(bracketSizeFor),
    [0, 1, 2, 4, 4, 8, 8, 16],
  );
  assert.deepEqual(standardSeedOrder(2), [1, 2]);
  assert.deepEqual(standardSeedOrder(4), [1, 4, 2, 3]);
  assert.deepEqual(standardSeedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
});

test("seeded shuffle is deterministic and a permutation", () => {
  const items = [1, 2, 3, 4, 5, 6, 7, 8];
  const a = shuffleWithSeed(items, 42);
  const b = shuffleWithSeed(items, 42);
  assert.deepEqual(a, b);
  assert.deepEqual([...a].sort((x, y) => x - y), items);
  assert.notDeepEqual(shuffleWithSeed(items, 7), a);
  assert.deepEqual(items, [1, 2, 3, 4, 5, 6, 7, 8]); // input untouched
});

test("four entries: two semifinals, best-of-3 final, and a 3rd-place match", () => {
  const fixtures = generateBracketFixtures([
    entry(1, 101),
    entry(2, 102),
    entry(3, 103),
    entry(4, 104),
  ]);
  assert.equal(fixtures.length, 4);
  const [sf1, sf2, final, third] = fixtures;
  assert.equal(sf1.roundLabel, "Semifinal");
  assert.deepEqual(sf1.team1, { kind: "players", userIds: [101] });
  assert.deepEqual(sf1.team2, { kind: "players", userIds: [104] });
  assert.deepEqual(sf2.team1, { kind: "players", userIds: [102] });
  assert.deepEqual(sf2.team2, { kind: "players", userIds: [103] });
  assert.equal(final.roundLabel, "Final");
  assert.equal(final.format, "best_of_3");
  assert.deepEqual(final.team1, { kind: "winnerOf", fixtureKey: sf1.key });
  assert.deepEqual(final.team2, { kind: "winnerOf", fixtureKey: sf2.key });
  assert.equal(third.isThirdPlace, true);
  assert.equal(third.format, "best_of_3");
  assert.deepEqual(third.team1, { kind: "loserOf", fixtureKey: sf1.key });
  assert.deepEqual(third.team2, { kind: "loserOf", fixtureKey: sf2.key });
});

test("three entries: top seed gets the bye, no third-place match", () => {
  const fixtures = generateBracketFixtures([
    entry(1, 101),
    entry(2, 102),
    entry(3, 103),
  ]);
  assert.equal(fixtures.length, 2);
  const [semi, final] = fixtures;
  assert.deepEqual(semi.team1, { kind: "players", userIds: [102] });
  assert.deepEqual(final.team1, { kind: "players", userIds: [101] });
  assert.deepEqual(final.team2, { kind: "winnerOf", fixtureKey: semi.key });
  assert.ok(!fixtures.some((f) => f.isThirdPlace));
});

test("five entries: one played first-round match, byes advance correctly, 3rd place exists", () => {
  const fixtures = generateBracketFixtures([
    entry(1, 101),
    entry(2, 102),
    entry(3, 103),
    entry(4, 104),
    entry(5, 105),
  ]);
  const firstRound = fixtures.filter((f) => f.roundNo === 1);
  assert.equal(firstRound.length, 1);
  assert.deepEqual(firstRound[0].team1, { kind: "players", userIds: [104] });
  assert.deepEqual(firstRound[0].team2, { kind: "players", userIds: [105] });
  assert.equal(firstRound[0].roundLabel, "Quarterfinal");

  const semis = fixtures.filter((f) => f.roundNo === 2);
  assert.equal(semis.length, 2);
  assert.deepEqual(semis[0].team1, { kind: "players", userIds: [101] });
  assert.deepEqual(semis[0].team2, { kind: "winnerOf", fixtureKey: firstRound[0].key });
  assert.deepEqual(semis[1].team1, { kind: "players", userIds: [102] });
  assert.deepEqual(semis[1].team2, { kind: "players", userIds: [103] });

  const third = fixtures.find((f) => f.isThirdPlace)!;
  assert.equal(third.format, "best_of_3");
  assert.deepEqual(third.team1, { kind: "loserOf", fixtureKey: semis[0].key });
  assert.deepEqual(third.team2, { kind: "loserOf", fixtureKey: semis[1].key });

  const final = fixtures.find((f) => f.roundLabel === "Final")!;
  assert.equal(final.format, "best_of_3");
});

test("two entries: single best-of-3 final; one/zero entries: no fixtures", () => {
  const two = generateBracketFixtures([entry(1, 101), entry(2, 102)]);
  assert.equal(two.length, 1);
  assert.equal(two[0].format, "best_of_3");
  assert.deepEqual(generateBracketFixtures([entry(1, 101)]), []);
  assert.deepEqual(generateBracketFixtures([]), []);
});

test("doubles entries keep both player ids in slot order", () => {
  const fixtures = generateBracketFixtures([
    entry(1, 101, 201),
    entry(2, 102, 202),
  ]);
  assert.deepEqual(fixtures[0].team1, { kind: "players", userIds: [101, 201] });
  assert.deepEqual(fixtures[0].team2, { kind: "players", userIds: [102, 202] });
});

test("bracket validation rejects duplicates and bad ids", () => {
  assert.throws(
    () => generateBracketFixtures([entry(1, 101), entry(2, 101)]),
    /twice/,
  );
  assert.throws(() => generateBracketFixtures([entry(0, 101), entry(2, 102)]), /entry ids/);
});

const MIN = 60_000;
const T0 = Date.UTC(2027, 2, 10, 1, 0, 0); // 09:00 Asia/Shanghai

function schedFixture(
  id: number,
  roundNo: number,
  format: "one_game" | "best_of_3",
  sources: number[] = [],
  isThirdPlace = false,
): ScheduleFixtureInput {
  return { id, roundNo, position: id, isThirdPlace, format, sourceFixtureIds: sources };
}

test("scheduler: parallel courts, dependency-ready starts, changeover included", () => {
  const fixtures = [
    schedFixture(1, 1, "one_game"),
    schedFixture(2, 1, "one_game"),
    schedFixture(3, 2, "best_of_3", [1, 2]),
  ];
  const scheduled = computeSchedule(fixtures, {
    courtsCount: 2,
    startTimeMs: T0,
    oneGameMs: 20 * MIN,
    bestOfThreeMs: 60 * MIN,
    changeoverMs: 5 * MIN,
  });
  const byId = new Map(scheduled.map((s) => [s.fixtureId, s]));
  assert.equal(byId.get(1)?.court, 1);
  assert.equal(byId.get(2)?.court, 2);
  assert.equal(byId.get(1)?.estimatedStartMs, T0);
  // Final waits for both semis (20+5) then runs 60+5.
  assert.equal(byId.get(3)?.estimatedStartMs, T0 + 25 * MIN);
  assert.equal(byId.get(3)?.endMs, T0 + 25 * MIN + 65 * MIN);
  assert.equal(byId.get(3)?.slotMinutes, 65);
});

test("scheduler: single court serializes; completed ends and court availability are honored", () => {
  const fixtures = [
    schedFixture(1, 1, "one_game"),
    schedFixture(2, 1, "one_game"),
    schedFixture(3, 2, "one_game", [1, 2]),
  ];
  const scheduled = computeSchedule(fixtures, {
    courtsCount: 1,
    startTimeMs: T0,
    oneGameMs: 20 * MIN,
    bestOfThreeMs: 60 * MIN,
    changeoverMs: 0,
    completedEndMs: new Map([[1, T0 + 90 * MIN]]),
    courtAvailableMs: [T0 + 50 * MIN],
  });
  const byId = new Map(scheduled.map((s) => [s.fixtureId, s]));
  // Fixture 2 scheduled fixture (not completed) starts at court-free time.
  assert.equal(byId.get(2)?.estimatedStartMs, T0 + 50 * MIN);
  // Final waits for the completed fixture's actual end (T0+90) too.
  assert.equal(byId.get(3)?.estimatedStartMs, T0 + 90 * MIN);

  assert.throws(
    () =>
      computeSchedule([schedFixture(9, 2, "one_game", [999])], {
        courtsCount: 1,
        startTimeMs: T0,
        oneGameMs: MIN,
        bestOfThreeMs: MIN,
        changeoverMs: 0,
      }),
    /source fixture 999/,
  );
});

test("tournament day start is 09:00 Asia/Shanghai", () => {
  assert.equal(tournamentDayStartMs("2027-03-10"), Date.UTC(2027, 2, 10, 1, 0, 0));
  assert.throws(() => tournamentDayStartMs("03/10/2027"), /YYYY-MM-DD/);
});

test("referee assignment balances load and avoids participants", () => {
  const fixtures = [
    { id: 1, estimatedStartMs: T0, endMs: T0 + 20 * MIN, participantUserIds: [101, 102] },
    { id: 2, estimatedStartMs: T0, endMs: T0 + 20 * MIN, participantUserIds: [103, 104] },
    { id: 3, estimatedStartMs: T0 + 30 * MIN, endMs: T0 + 50 * MIN, participantUserIds: [101, 103] },
  ];
  const assigned = assignReferees(fixtures, [201, 202, 101]);
  // F1: roster order minus participant 101 -> 201. F2 overlaps F1: 202.
  // F3 later: 101 is a participant -> counts tie between 201/202 -> 201? 101 excluded, 201 has 1, 202 has 1 -> roster order 201.
  assert.equal(assigned.get(1), 201);
  assert.equal(assigned.get(2), 202);
  assert.equal(assigned.get(3), 201);
});

test("referee assignment excludes playing overlaps and reports unassigned", () => {
  const fixtures = [
    // Referee candidate 201 plays in fixture 2 at the same time as fixture 1.
    { id: 1, estimatedStartMs: T0, endMs: T0 + 20 * MIN, participantUserIds: [101, 102] },
    { id: 2, estimatedStartMs: T0, endMs: T0 + 20 * MIN, participantUserIds: [201, 103] },
    { id: 3, estimatedStartMs: T0, endMs: T0 + 20 * MIN, participantUserIds: [104, 105] },
  ];
  const assigned = assignReferees(fixtures, [201, 202]);
  assert.equal(assigned.get(1), 202); // 201 is playing in overlapping #2
  // 202 is refereeing overlapping #1 and 201 plays in #2, so nobody is eligible.
  assert.equal(assigned.get(2), null);
  assert.equal(assigned.get(3), null); // both busy/playing at the same time

  const later = assignReferees(
    [
      { id: 1, estimatedStartMs: T0, endMs: T0 + 20 * MIN, participantUserIds: [101, 102] },
      { id: 2, estimatedStartMs: T0 + 20 * MIN, endMs: T0 + 40 * MIN, participantUserIds: [201, 103] },
    ],
    [201],
  );
  assert.equal(later.get(1), 201);
  assert.equal(later.get(2), null); // 201 now playing
});

test("existing assignments are preserved and counted", () => {
  const fixtures = [
    { id: 1, estimatedStartMs: T0, endMs: T0 + 20 * MIN, participantUserIds: [101, 102] },
    { id: 2, estimatedStartMs: T0 + 30 * MIN, endMs: T0 + 50 * MIN, participantUserIds: [103, 104] },
    { id: 3, estimatedStartMs: T0 + 60 * MIN, endMs: T0 + 80 * MIN, participantUserIds: [105, 106] },
  ];
  const assigned = assignReferees(fixtures, [201, 202], new Map([[1, 202]]));
  assert.equal(assigned.get(1), 202); // preserved
  assert.equal(assigned.get(2), 201); // 202 already has one
  assert.equal(assigned.get(3), 201); // tied 1-1 -> roster order (201 first)
});
