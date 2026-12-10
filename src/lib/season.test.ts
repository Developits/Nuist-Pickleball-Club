import assert from "node:assert/strict";
import test from "node:test";
import {
  nextSeasonPeriod,
  previousSeasonPeriod,
  seasonPeriodForInstant,
} from "./season.ts";

const FALL_2026 = {
  label: "2026\u20132027 Fall",
  startsOn: "2026-09-01",
  endsOn: "2027-02-28",
};
const SPRING_2027 = {
  label: "2027 Spring",
  startsOn: "2027-03-01",
  endsOn: "2027-08-31",
};
const FALL_2027 = {
  label: "2027\u20132028 Fall",
  startsOn: "2027-09-01",
  endsOn: "2028-02-29",
};

test("December instant belongs to the Fall season that started in September", () => {
  assert.deepEqual(
    seasonPeriodForInstant(new Date("2026-12-11T15:00:00Z")),
    FALL_2026,
  );
});

test("January/February belong to the previous September's Fall season", () => {
  assert.deepEqual(
    seasonPeriodForInstant(new Date("2027-01-15T12:00:00Z")),
    FALL_2026,
  );
});

test("leap years end the Fall season on Feb 29", () => {
  assert.equal(
    seasonPeriodForInstant(new Date("2028-01-15T12:00:00Z")).endsOn,
    "2028-02-29",
  );
  assert.deepEqual(
    seasonPeriodForInstant(new Date("2027-09-01T00:00:00Z")),
    FALL_2027,
  );
});

test("boundaries follow Asia/Shanghai, not UTC", () => {
  // 2026-08-31T16:30Z is already Sep 1 in Shanghai.
  assert.deepEqual(
    seasonPeriodForInstant(new Date("2026-08-31T16:30:00Z")),
    FALL_2026,
  );
  // 2027-03-01T00:00Z is Mar 1 morning in Shanghai -> Spring.
  assert.deepEqual(
    seasonPeriodForInstant(new Date("2027-03-01T00:00:00Z")),
    SPRING_2027,
  );
  // 2027-08-31T16:00Z is Sep 1 00:00 in Shanghai -> next Fall.
  assert.deepEqual(
    seasonPeriodForInstant(new Date("2027-08-31T16:00:00Z")),
    FALL_2027,
  );
});

test("next/previous periods step Fall <-> Spring across years", () => {
  assert.deepEqual(nextSeasonPeriod(FALL_2026), SPRING_2027);
  assert.deepEqual(nextSeasonPeriod(SPRING_2027), FALL_2027);
  assert.deepEqual(previousSeasonPeriod(FALL_2026), {
    label: "2026 Spring",
    startsOn: "2026-03-01",
    endsOn: "2026-08-31",
  });
  assert.deepEqual(previousSeasonPeriod(SPRING_2027), FALL_2026);
  assert.throws(
    () => nextSeasonPeriod({ startsOn: "2026-01-01" }),
    /Invalid season start/,
  );
});
