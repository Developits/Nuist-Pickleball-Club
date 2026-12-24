export type FieldErrors = Record<string, string>;

export interface NoticeFormValues {
  title: string;
  body: string;
}

export interface TournamentEditFormValues {
  title: string;
  startsOn: string;
  endsOn: string;
  venue: string;
  announcement: string;
}

export interface TournamentCategoryFormValues {
  category: string;
  enabled: boolean;
  entryCap: string;
  deadline: string;
}

export interface TournamentFormValues extends TournamentEditFormValues {
  courtsCount: string;
  maxEntries: string;
  oneGameMinutes: string;
  bestOfThreeMinutes: string;
  changeoverMinutes: string;
  categories: TournamentCategoryFormValues[];
}

function isValidDateOnly(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function validateTournamentDetails(values: TournamentEditFormValues): FieldErrors {
  const errors: FieldErrors = {};
  const title = values.title.trim();
  if (title.length === 0 || title.length > 200) {
    errors.title = "Title is required (1-200 characters).";
  }
  const startsValid = isValidDateOnly(values.startsOn);
  const endsValid = isValidDateOnly(values.endsOn);
  if (!startsValid) {
    errors.startsOn = "Starts on must be a valid YYYY-MM-DD date.";
  }
  if (!endsValid) {
    errors.endsOn = "Ends on must be a valid YYYY-MM-DD date.";
  } else if (startsValid && values.endsOn < values.startsOn) {
    errors.endsOn = "Ends on must be on or after starts on.";
  }
  if (values.venue.length > 200) {
    errors.venue = "Venue must be 200 characters or fewer.";
  }
  if (values.announcement.length > 5000) {
    errors.announcement = "Announcement must be 5000 characters or fewer.";
  }
  return errors;
}

export function validateTournamentEditForm(
  values: TournamentEditFormValues,
): FieldErrors {
  return validateTournamentDetails(values);
}

function isWholeNumberInRange(
  raw: string,
  min: number,
  max: number,
): boolean {
  const value = raw.trim();
  if (!/^\d+$/.test(value)) return false;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= min && parsed <= max;
}

export function validateTournamentForm(
  values: TournamentFormValues,
): FieldErrors {
  const errors = validateTournamentDetails(values);
  if (!isWholeNumberInRange(values.courtsCount, 1, 20)) {
    errors.courtsCount = "Courts must be a whole number from 1 to 20.";
  }
  if (!isWholeNumberInRange(values.oneGameMinutes, 5, 240)) {
    errors.oneGameMinutes = "One-game minutes must be a whole number from 5 to 240.";
  }
  if (!isWholeNumberInRange(values.bestOfThreeMinutes, 10, 480)) {
    errors.bestOfThreeMinutes = "Best-of-3 minutes must be a whole number from 10 to 480.";
  }
  if (!isWholeNumberInRange(values.changeoverMinutes, 0, 60)) {
    errors.changeoverMinutes = "Changeover minutes must be a whole number from 0 to 60.";
  }
  if (
    values.maxEntries.trim() !== "" &&
    !isWholeNumberInRange(values.maxEntries, 1, Number.MAX_SAFE_INTEGER)
  ) {
    errors.maxEntries = "Max entries per student must be a positive whole number or blank.";
  }

  const enabled = values.categories.filter((category) => category.enabled);
  if (enabled.length === 0) {
    errors.categories = "Select at least one category.";
  }
  for (const category of enabled) {
    if (
      category.entryCap.trim() !== "" &&
      !isWholeNumberInRange(category.entryCap, 1, Number.MAX_SAFE_INTEGER)
    ) {
      errors[`cap:${category.category}`] =
        "Entry cap must be a positive whole number or blank.";
    }
    if (
      category.deadline.trim() !== "" &&
      Number.isNaN(Date.parse(category.deadline))
    ) {
      errors[`deadline:${category.category}`] =
        "Enter a valid registration deadline.";
    }
  }
  return errors;
}

export function validateNoticeForm(values: NoticeFormValues): FieldErrors {
  const errors: FieldErrors = {};
  const title = values.title.trim();
  if (title.length === 0) {
    errors.title = "Title is required.";
  } else if (title.length > 200) {
    errors.title = "Title must be 200 characters or fewer.";
  }
  const body = values.body.trim();
  if (body.length === 0) {
    errors.body = "Body is required.";
  } else if (body.length > 5000) {
    errors.body = "Body must be 5000 characters or fewer.";
  }
  return errors;
}

export function filterTournaments<
  T extends { tournament: { title: string; venue: string; status: string } },
>(items: T[], query: string, status: string): T[] {
  const needle = query.trim().toLowerCase();
  return items.filter((item) => {
    const tournament = item.tournament;
    if (status !== "all" && tournament.status !== status) return false;
    if (needle === "") return true;
    return `${tournament.title} ${tournament.venue}`
      .toLowerCase()
      .includes(needle);
  });
}

export function filterNotices<
  T extends { title: string; body: string; pinned: boolean },
>(notices: T[], query: string): T[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return notices;
  return notices.filter((notice) =>
    `${notice.title} ${notice.body}`.toLowerCase().includes(needle),
  );
}
