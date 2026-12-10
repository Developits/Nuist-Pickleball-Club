/**
 * Season periods (PRD §5): Fall = Sep 1 – Feb 28/29, Spring = Mar 1 – Aug 31.
 * Boundaries are calendar dates in Asia/Shanghai (confirmed 2026-12-10),
 * never server-local time.
 */
export const SEASON_TIME_ZONE = "Asia/Shanghai";

export interface SeasonPeriod {
  label: string;
  startsOn: string;
  endsOn: string;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function formatDate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function fallPeriod(startYear: number): SeasonPeriod {
  return {
    label: `${startYear}–${startYear + 1} Fall`,
    startsOn: formatDate(startYear, 9, 1),
    endsOn: formatDate(startYear + 1, 2, isLeapYear(startYear + 1) ? 29 : 28),
  };
}

function springPeriod(year: number): SeasonPeriod {
  return {
    label: `${year} Spring`,
    startsOn: formatDate(year, 3, 1),
    endsOn: formatDate(year, 8, 31),
  };
}

export function seasonPeriodForDateParts(
  year: number,
  month: number,
): SeasonPeriod {
  if (month >= 9) {
    return fallPeriod(year);
  }
  if (month >= 3) {
    return springPeriod(year);
  }
  // January/February belong to the Fall season that started last September.
  return fallPeriod(year - 1);
}

/** Calendar date (y/m/d) of an instant in Asia/Shanghai. */
export function shanghaiDateParts(instant: Date): {
  year: number;
  month: number;
  day: number;
} {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: SEASON_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const get = (type: string): number => {
    const part = parts.find((p) => p.type === type);
    if (!part) throw new Error("Failed to resolve Shanghai date.");
    return Number(part.value);
  };
  return { year: get("year"), month: get("month"), day: get("day") };
}

export function seasonPeriodForInstant(instant: Date): SeasonPeriod {
  const { year, month } = shanghaiDateParts(instant);
  return seasonPeriodForDateParts(year, month);
}

function parsePeriodStart(period: Pick<SeasonPeriod, "startsOn">): {
  year: number;
  month: number;
} {
  const match = /^(\d{4})-(03|09)-01$/.exec(period.startsOn);
  if (!match) {
    throw new Error("Invalid season start date.");
  }
  return { year: Number(match[1]), month: Number(match[2]) };
}

export function nextSeasonPeriod(
  period: Pick<SeasonPeriod, "startsOn">,
): SeasonPeriod {
  const { year, month } = parsePeriodStart(period);
  return month === 9 ? springPeriod(year + 1) : fallPeriod(year);
}

export function previousSeasonPeriod(
  period: Pick<SeasonPeriod, "startsOn">,
): SeasonPeriod {
  const { year, month } = parsePeriodStart(period);
  return month === 9 ? springPeriod(year) : fallPeriod(year - 1);
}
